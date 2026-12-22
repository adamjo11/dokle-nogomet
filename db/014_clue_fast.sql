-- Ubrzanje: career_player_of se racuna jednom (prije za svaki redak, ~12 s pri 3500 igraca).
create or replace function clue_player_of(p_date date) returns int
language sql stable as $$
  select id from players
   where active and id <> (select career_player_of(p_date))
   order by md5('g' || id::text || p_date::text) limit 1
$$;
