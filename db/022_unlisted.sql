-- 022_unlisted.sql — odgovor koji nije na popisu: 0 bodova ('unlisted'); igrač ga može prijaviti na provjeru
alter table play_answers drop constraint if exists play_answers_status_check;
alter table play_answers add constraint play_answers_status_check
  check (status in ('matched','pending','rejected','empty','late','unlisted'));

create or replace function submit_answer(p_play uuid, p_raw text)
returns table(o_pos smallint, o_status text, o_km int, o_answer text, o_total_km int, o_finished boolean, o_base int, o_mult numeric)
language plpgsql as $$
declare
  pl plays%rowtype; ed editions%rowtype; a answers%rowtype;
  cat int; n text; base int := 0; mult numeric := 1; aid bigint; k int := 0; st text; elapsed numeric; nq int; fin boolean := false;
begin
  select * into pl from plays where id = p_play for update;
  if not found then raise exception 'partija ne postoji'; end if;
  if pl.finished_at is not null then raise exception 'partija je završena'; end if;
  select * into ed from editions where id = pl.edition_id;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = pl.current_pos;
  select count(*) into nq from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date;

  elapsed := extract(epoch from (now() - pl.question_started_at));
  n := left(norm_text(p_raw), 60);

  if n = '' then st := 'empty';
  elsif elapsed > ed.seconds_per_q + 3 then st := 'late';
  else
    aid := match_answer(cat, n);
    if aid is null then
      if length(n) >= 2 then st := 'unlisted'; else st := 'empty'; end if;
    else
      select * into a from answers where id = aid;
      if a.status = 'approved' then
        st := 'matched'; base := km_for_share(answer_share(aid));
        if elapsed < 7 then mult := 1.1; elsif elapsed >= ed.seconds_per_q - 7 then mult := 0.9; end if;
        k := round(base * mult)::int;
        update answers set hits = hits + 1 where id = aid;
      elsif a.status = 'pending' then st := 'unlisted';     -- tuđa prijava još čeka; 0 bodova dok se ne odobri
      else st := 'rejected'; end if;
    end if;
  end if;

  insert into play_answers(play_id, pos, category_id, raw_input, norm_input, answer_id, status, km, mult)
    values (pl.id, pl.current_pos, cat, left(p_raw, 200), n, aid, st, k, mult);

  fin := pl.current_pos >= nq;
  update plays set total_km = total_km + k,
         current_pos = case when fin then current_pos else current_pos + 1 end,
         question_started_at = now(),
         finished_at = case when fin then now() end
   where id = pl.id;

  return query select pl.current_pos, st, k, a.display, pl.total_km + k, fin, base, mult;
end $$;

-- Igrač prijavljuje svoj neprepoznati odgovor na provjeru: tek tada ulazi u red za odobravanje.
create or replace function report_answer(p_play uuid, p_pos int) returns text
language plpgsql as $$
declare pa play_answers%rowtype; aid bigint; ap answers%rowtype;
begin
  select * into pa from play_answers where play_id = p_play and pos = p_pos for update;
  if not found or pa.status <> 'unlisted' then return 'none'; end if;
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
    return 'approved';
  elsif ap.status = 'rejected' then
    update play_answers set answer_id = aid, status = 'rejected', km = 0 where play_id = p_play and pos = p_pos;
    return 'rejected';
  end if;
  update play_answers set answer_id = aid, status = 'pending', km = 0 where play_id = p_play and pos = p_pos;
  update answers set hits = hits + 1 where id = aid;
  return 'pending';
end $$;
