-- 020_speed.sql — brzi odgovor (prvih 7 s) x1.1, spori (zadnjih 7 s) x0.9
alter table play_answers add column if not exists mult numeric not null default 1;
drop function if exists submit_answer_at(uuid, text, int);
drop function if exists submit_answer(uuid, text);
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
  elsif elapsed > ed.seconds_per_q + 3 then st := 'late';   -- 3 s tolerancije za mrežu
  else
    aid := match_answer(cat, n);
    if aid is null and length(n) >= 2 then
      insert into answers(category_id, display, norm, status)
        values (cat, left(btrim(p_raw), 60), n, 'pending')
        on conflict (category_id, norm) do nothing returning id into aid;
      if aid is null then select id into aid from answers where category_id = cat and norm = n; end if;
      insert into answer_aliases values (cat, n, aid) on conflict do nothing;
    end if;
    if aid is null then st := 'empty';
    else
      select * into a from answers where id = aid;
      if a.status = 'approved' then st := 'matched'; base := km_for_share(answer_share(aid)); k := base;
        if elapsed < 7 then mult := 1.1; elsif elapsed >= ed.seconds_per_q - 7 then mult := 0.9; end if;
        k := round(base * mult)::int;
      elsif a.status = 'pending' then st := 'pending'; k := ed.pending_km; base := k;
      else st := 'rejected'; k := 0; end if;
      update answers set hits = hits + 1 where id = aid;   -- poslije bodovanja, da odgovor ne pomaže sam sebi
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

create or replace function submit_answer_at(p_play uuid, p_raw text, p_expected_pos int)
returns table(o_pos smallint, o_status text, o_km int, o_answer text, o_total_km int, o_finished boolean, o_transport text, o_mult numeric)
language plpgsql as $$
declare cur smallint;
begin
  select current_pos into cur from plays where id = p_play for update;
  if cur is null then raise exception 'partija ne postoji'; end if;
  if cur <> p_expected_pos then raise exception 'pogrešno pitanje' using errcode = 'P0002'; end if;
  return query select s.o_pos, s.o_status, s.o_km, s.o_answer, s.o_total_km, s.o_finished, transport_for_km(s.o_base), s.o_mult
                 from submit_answer(p_play, p_raw) s;
end $$;

create or replace function approve_answer(p_answer bigint, p_merge_into bigint default null) returns void
language plpgsql as $$
begin
  if p_merge_into is not null then
    update answer_aliases set answer_id = p_merge_into where answer_id = p_answer;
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
  perform recompute_totals();
end $$;
