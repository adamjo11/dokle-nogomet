-- Igra "Pogodi igrača": dnevni igrač s tragovima koji se otkrivaju uz svaki promašaj.
create table if not exists clue_plays (
  user_id    uuid not null references users(id) on delete cascade,
  play_date  date not null,
  player_id  int  not null references players(id),
  guesses    int[] not null default '{}',
  finished   boolean not null default false,
  won        boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, play_date)
);
create index if not exists clue_plays_date_idx on clue_plays (play_date, won);

-- Drugačiji poredak nego u "Pogodi karijeru" i nikad isti igrač istog dana.
create or replace function clue_player_of(p_date date) returns int
language sql stable as $$
  select id from players
   where active and id <> career_player_of(p_date)
   order by md5('g' || id::text || p_date::text) limit 1
$$;
