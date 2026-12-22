-- 018_suggest.sql — približan upis se više ne prihvaća tiho: igrač dobiva prijedlog i potvrđuje ("Jesi li mislio na ...?")
create or replace function match_answer(p_cat int, p_norm text) returns bigint
language sql stable as $$
  select answer_id from answer_aliases where category_id = p_cat and alias_norm = p_norm
$$;

-- Najbliži odobreni odgovor za trenutno pitanje; prazno ako je upis točan, prekratak, kasno ili nema sličnog
create or replace function suggest_for(p_play uuid, p_raw text) returns table(answer_id bigint, display text)
language plpgsql stable as $$
declare pl plays%rowtype; ed editions%rowtype; cat int; n text; elapsed numeric; d int;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is not null then return; end if;
  select * into ed from editions where id = pl.edition_id;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = pl.current_pos;
  elapsed := extract(epoch from (now() - pl.question_started_at));
  if elapsed > ed.seconds_per_q then return; end if;
  n := left(norm_text(p_raw), 60);
  if length(n) < 3 then return; end if;
  if exists (select 1 from answer_aliases where category_id = cat and alias_norm = n) then return; end if;
  d := case when length(n) > 10 then 3 when length(n) > 6 then 2 when length(n) > 3 then 1 else 0 end;
  return query
    select a.id, a.display
      from answer_aliases al join answers a on a.id = al.answer_id
     where al.category_id = cat and a.status = 'approved'
       and ((d > 0 and abs(length(al.alias_norm) - length(n)) <= d and levenshtein(al.alias_norm, n) <= d)
         or (length(n) >= 4 and left(al.alias_norm, length(n)) = n)
         or (length(n) >= 5 and al.alias_norm like '% ' || n || '%'))
     order by levenshtein(left(al.alias_norm, 60), n), (a.prior_weight + a.hits) desc
     limit 1;
end $$;

-- Prikazno ime odgovora, ali samo ako pripada kategoriji trenutnog pitanja
create or replace function answer_display_for(p_play uuid, p_answer bigint) returns text
language sql stable as $$
  select a.display from plays pl
    join daily_game_categories dc on dc.edition_id = pl.edition_id and dc.game_date = pl.game_date and dc.pos = pl.current_pos
    join answers a on a.category_id = dc.category_id and a.id = p_answer and a.status = 'approved'
   where pl.id = p_play
$$;
