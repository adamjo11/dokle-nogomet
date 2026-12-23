-- Priznat odgovor iz prijave nakon partije donosi bodove: kategorija dobiva bolji od dva rezultata
-- (odgovor koji je igrač predao ili priznati odgovor), bez dvostrukog zbrajanja, pa se ukupni rezultat preračuna.
alter table play_misses add column if not exists answer_id bigint;
alter table play_misses add column if not exists credited boolean not null default false;

create or replace function apply_miss_credits() returns void
language plpgsql as $$
declare m record; k int;
begin
  for m in
    select pm.play_id, pm.pos, pm.norm, pm.answer_id, pm.raw, a.category_id
      from play_misses pm join answers a on a.id = pm.answer_id
     where pm.reported and not pm.credited and a.status = 'approved'
     order by pm.play_id, pm.pos
  loop
    k := km_for_share(answer_share(m.answer_id));
    insert into play_answers(play_id, pos, category_id, raw_input, norm_input, answer_id, status, km, mult)
      values (m.play_id, m.pos, m.category_id, m.raw, m.norm, m.answer_id, 'matched', k, 1)
      on conflict (play_id, pos) do update
        set answer_id = excluded.answer_id, raw_input = excluded.raw_input, norm_input = excluded.norm_input,
            status = 'matched', km = excluded.km, mult = 1
        where play_answers.km < excluded.km;
    update play_misses set credited = true where play_id = m.play_id and pos = m.pos and norm = m.norm;
  end loop;
  perform recompute_totals();
end $$;

create or replace function report_miss(p_play uuid, p_pos int, p_norm text) returns text
language plpgsql as $$
declare pl plays%rowtype; m play_misses%rowtype; cat int; aid bigint; st text;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is null then return 'none'; end if;
  select * into m from play_misses where play_id = p_play and pos = p_pos and norm = p_norm;
  if not found then return 'none'; end if;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = p_pos;
  aid := match_answer(cat, m.norm);
  if aid is null then
    insert into answers(category_id, display, norm, status) values (cat, m.raw, m.norm, 'pending')
      on conflict (category_id, norm) do nothing returning id into aid;
    if aid is null then select id into aid from answers where category_id = cat and norm = m.norm; end if;
    insert into answer_aliases values (cat, m.norm, aid) on conflict do nothing;
  end if;
  select status into st from answers where id = aid;
  if st = 'pending' then update answers set hits = hits + 1 where id = aid; end if;
  perform add_report(pl.user_id, cat, aid, m.raw, m.norm, coalesce(st, 'pending'));
  update play_misses set reported = true, answer_id = aid where play_id = p_play and pos = p_pos and norm = p_norm;
  if st = 'approved' then perform apply_miss_credits(); end if;
  return coalesce(st, 'none');
end $$;

create or replace function approve_answer(p_answer bigint, p_merge_into bigint default null) returns void
language plpgsql as $$
begin
  if p_merge_into is not null then
    update answer_aliases set answer_id = p_merge_into where answer_id = p_answer;
    update play_misses set answer_id = p_merge_into where answer_id = p_answer;
    update play_answers set answer_id = p_merge_into, status = 'matched' where answer_id = p_answer;
    update answers set hits = hits + (select hits from answers where id = p_answer) where id = p_merge_into;
    delete from answers where id = p_answer;
    update play_answers set km = round(km_for_share(answer_share(p_merge_into)) * mult)::int
     where answer_id = p_merge_into and status = 'matched';
  else
    update answers set status = 'approved', prior_weight = greatest(prior_weight, 1) where id = p_answer;
    update play_answers set status = 'matched', km = round(km_for_share(answer_share(p_answer)) * mult)::int
     where answer_id = p_answer and status = 'pending';
  end if;
  perform apply_miss_credits();
end $$;

-- postojeće prijave: poveži s odgovorom (da bi se mogle priznati), pa primijeni odobrene
update play_misses pm set answer_id = al.answer_id
  from plays p, daily_game_categories d, answer_aliases al
 where pm.reported and pm.answer_id is null and p.id = pm.play_id
   and d.edition_id = p.edition_id and d.game_date = p.game_date and d.pos = pm.pos
   and al.category_id = d.category_id and al.alias_norm = pm.norm;
select apply_miss_credits();
