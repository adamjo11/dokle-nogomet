-- Admin bira igrača dana za "Pogodi karijeru" i "Pogodi igrača"; bez odabira ostaje determinističan nasumični izbor.
create table if not exists scheduled_players (
  game      text not null check (game in ('karijera','igrac')),
  game_date date not null,
  player_id int  not null references players(id),
  primary key (game, game_date)
);

create or replace function career_player_of(p_date date) returns int
language sql stable as $$
  select coalesce(
    (select player_id from scheduled_players where game = 'karijera' and game_date = p_date),
    (select id from players
      where active and id is distinct from (select player_id from scheduled_players where game = 'igrac' and game_date = p_date)
      order by md5(id::text || p_date::text) limit 1))
$$;

create or replace function clue_player_of(p_date date) returns int
language sql stable as $$
  select coalesce(
    (select player_id from scheduled_players where game = 'igrac' and game_date = p_date),
    (select id from players
      where active and id <> (select career_player_of(p_date))
      order by md5('g' || id::text || p_date::text) limit 1))
$$;
