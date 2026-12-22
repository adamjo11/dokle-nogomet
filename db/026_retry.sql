-- Neprepoznat odgovor ne troši pitanje dok ima vremena: provjera bez upisa i prijava teksta na provjeru.
create or replace function probe_answer(p_play uuid, p_raw text) returns text
language plpgsql as $$
declare pl plays%rowtype; ed editions%rowtype; cat int; n text; aid bigint; elapsed numeric;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is not null then return 'none'; end if;
  select * into ed from editions where id = pl.edition_id;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = pl.current_pos;
  n := left(norm_text(p_raw), 60);
  if n = '' then return 'empty'; end if;
  elapsed := extract(epoch from (now() - pl.question_started_at));
  if elapsed > ed.seconds_per_q then return 'late'; end if;
  aid := match_answer(cat, n);
  if aid is not null and (select status from answers where id = aid) = 'approved' then return 'matched'; end if;
  return 'retry';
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
  return coalesce(st, 'none');
end $$;
