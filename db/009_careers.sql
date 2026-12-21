-- Igra "Pogodi karijeru": tablica igrača s klubovima po redu + dnevne partije.

create table if not exists players (
  id         serial primary key,
  name       text   not null,
  norm       text   not null unique,
  aliases    text[] not null default '{}',   -- normalizirani alternativni nazivi (prezime, nadimak)
  country    text   not null,
  position   text   not null,
  born       int    not null,
  clubs      text[] not null,                -- seniorski klubovi po redu
  active     boolean not null default true
);
create index if not exists players_norm_idx on players (norm text_pattern_ops);

create table if not exists career_plays (
  user_id    uuid not null references users(id) on delete cascade,
  play_date  date not null,
  player_id  int  not null references players(id),
  guesses    int[] not null default '{}',    -- id-evi pogođenih igrača po redu
  finished   boolean not null default false,
  won        boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, play_date)
);
create index if not exists career_plays_date_idx on career_plays (play_date, won);

-- Idempotentni upsert popisa igrača iz repozitorija (web/data/players.json).
-- p_data: [{name, aliases:[..], country, position, born, clubs:[..]}]
create or replace function sync_players(p_data jsonb) returns jsonb
language plpgsql as $$
declare
  x jsonb; n_new int := 0; n_upd int := 0; ex int;
begin
  for x in select * from jsonb_array_elements(p_data) loop
    select id into ex from players where norm = norm_text(x->>'name');
    if ex is null then
      insert into players(name, norm, aliases, country, position, born, clubs)
      values (x->>'name', norm_text(x->>'name'),
              coalesce((select array_agg(distinct norm_text(a)) from jsonb_array_elements_text(x->'aliases') a), '{}'),
              x->>'country', x->>'position', (x->>'born')::int,
              (select array_agg(c) from jsonb_array_elements_text(x->'clubs') c));
      n_new := n_new + 1;
    else
      update players set name = x->>'name',
             aliases = coalesce((select array_agg(distinct norm_text(a)) from jsonb_array_elements_text(x->'aliases') a), '{}'),
             country = x->>'country', position = x->>'position', born = (x->>'born')::int,
             clubs = (select array_agg(c) from jsonb_array_elements_text(x->'clubs') c)
       where id = ex;
      n_upd := n_upd + 1;
    end if;
  end loop;
  return jsonb_build_object('new', n_new, 'updated', n_upd, 'total', (select count(*) from players));
end $$;

-- Igrač dana: determinističan izbor po datumu (ne ponavlja se dok ne prođu svi, grubo: poredak po md5).
create or replace function career_player_of(p_date date) returns int
language sql stable as $$
  select id from players where active order by md5(id::text || p_date::text) limit 1
$$;
