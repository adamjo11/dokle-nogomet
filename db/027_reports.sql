-- Prijave odgovora na provjeru: igrač vidi status i objašnjenje, a pri ulasku dobiva obavijest o odluci.
create table if not exists answer_reports (
  id          bigserial primary key,
  user_id     uuid not null references users(id) on delete cascade,
  category_id int not null,
  answer_id   bigint,
  text        text not null,
  norm        text not null,
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  reason      text,
  merged_to   text,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  seen_at     timestamptz,
  unique (user_id, category_id, norm)
);
create index if not exists answer_reports_user_idx on answer_reports (user_id, created_at desc);
create index if not exists answer_reports_answer_idx on answer_reports (answer_id) where status = 'pending';

create or replace function add_report(p_user uuid, p_cat int, p_aid bigint, p_raw text, p_norm text, p_st text) returns void
language sql as $$
  insert into answer_reports(user_id, category_id, answer_id, text, norm, status, decided_at, seen_at)
  values (p_user, p_cat, p_aid, left(btrim(p_raw), 60), p_norm,
          case when p_st in ('approved','rejected') then p_st else 'pending' end,
          case when p_st in ('approved','rejected') then now() end,
          case when p_st in ('approved','rejected') then now() end)
  on conflict (user_id, category_id, norm) do nothing;
$$;

-- Odluka administratora: svi koji čekaju na taj odgovor dobivaju ishod (i objašnjenje) i novu obavijest.
create or replace function decide_reports(p_answer bigint, p_status text, p_reason text, p_merged_to text) returns void
language sql as $$
  update answer_reports set status = p_status, reason = nullif(btrim(coalesce(p_reason, '')), ''), merged_to = p_merged_to,
         decided_at = now(), seen_at = null
   where answer_id = p_answer and status = 'pending';
$$;

create or replace function report_answer(p_play uuid, p_pos int) returns text
language plpgsql as $$
declare pa play_answers%rowtype; aid bigint; ap answers%rowtype; uid uuid;
begin
  select * into pa from play_answers where play_id = p_play and pos = p_pos for update;
  if not found or pa.status <> 'unlisted' then return 'none'; end if;
  select user_id into uid from plays where id = p_play;
  aid := pa.answer_id;
  if aid is null then
    insert into answers(category_id, display, norm, status)
      values (pa.category_id, left(btrim(pa.raw_input), 60), pa.norm_input, 'pending')
      on conflict (category_id, norm) do nothing returning id into aid;
    if aid is null then select id into aid from answers where category_id = pa.category_id and norm = pa.norm_input; end if;
    insert into answer_aliases values (pa.category_id, pa.norm_input, aid) on conflict do nothing;
  end if;
  select * into ap from answers where id = aid;
  if ap.status = 'approved' then
    update play_answers set answer_id = aid, status = 'matched', km = km_for_share(answer_share(aid)) where play_id = p_play and pos = p_pos;
    perform recompute_totals();
    perform add_report(uid, pa.category_id, aid, pa.raw_input, pa.norm_input, 'approved');
    return 'approved';
  elsif ap.status = 'rejected' then
    update play_answers set answer_id = aid, status = 'rejected', km = 0 where play_id = p_play and pos = p_pos;
    perform add_report(uid, pa.category_id, aid, pa.raw_input, pa.norm_input, 'rejected');
    return 'rejected';
  end if;
  update play_answers set answer_id = aid, status = 'pending', km = 0 where play_id = p_play and pos = p_pos;
  update answers set hits = hits + 1 where id = aid;
  perform add_report(uid, pa.category_id, aid, pa.raw_input, pa.norm_input, 'pending');
  return 'pending';
end $$;

create or replace function report_text(p_play uuid, p_raw text) returns text
language plpgsql as $$
declare pl plays%rowtype; cat int; n text; aid bigint; st text;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is not null then return 'none'; end if;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = pl.current_pos;
  n := left(norm_text(p_raw), 60);
  if length(n) < 2 then return 'none'; end if;
  aid := match_answer(cat, n);
  if aid is null then
    insert into answers(category_id, display, norm, status)
      values (cat, left(btrim(p_raw), 60), n, 'pending')
      on conflict (category_id, norm) do nothing returning id into aid;
    if aid is null then select id into aid from answers where category_id = cat and norm = n; end if;
    insert into answer_aliases values (cat, n, aid) on conflict do nothing;
  end if;
  select status into st from answers where id = aid;
  if st = 'pending' then update answers set hits = hits + 1 where id = aid; end if;
  perform add_report(pl.user_id, cat, aid, p_raw, n, coalesce(st, 'pending'));
  return coalesce(st, 'none');
end $$;

-- Već postojeće prijave na čekanju (prije ove izmjene)
insert into answer_reports(user_id, category_id, answer_id, text, norm, status)
  select p.user_id, pa.category_id, pa.answer_id, left(btrim(pa.raw_input), 60), pa.norm_input, 'pending'
    from play_answers pa join plays p on p.id = pa.play_id
    join answers a on a.id = pa.answer_id and a.status = 'pending'
   where pa.status = 'pending' and pa.answer_id is not null
  on conflict do nothing;
