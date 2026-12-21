-- 001_schema.sql — tablice za dnevnu kviz igru (PostgreSQL 14+)
create extension if not exists unaccent;
create extension if not exists fuzzystrmatch;   -- levenshtein()

-- Normalizacija: mala slova, bez dijakritika (č,ć,š,ž,đ), samo slova/brojke/razmaci
create or replace function norm_text(t text) returns text
language sql immutable parallel safe as $$
  select btrim(regexp_replace(regexp_replace(
           lower(unaccent('unaccent'::regdictionary, translate(coalesce(t,''), 'đĐ', 'dD'))),
           '[^a-z0-9]+', ' ', 'g'), '\s+', ' ', 'g'))
$$;

-- Edicije: ista igra, različite teme (nogomet, geometrija, ...)
create table editions (
  id                 serial primary key,
  slug               text not null unique,
  name               text not null,
  goal_km            int  not null default 1000,
  seconds_per_q      int  not null default 25,
  questions_per_day  int  not null default 8,
  pending_km         int  not null default 120   -- privremeni bodovi za nepoznat odgovor
);

create table categories (
  id          serial primary key,
  edition_id  int  not null references editions(id) on delete cascade,
  slug        text not null,
  name        text not null,
  active      boolean not null default true,
  unique (edition_id, slug)
);

-- Odgovori po kategoriji. weight = prior_weight (početna procjena) + hits (stvarni igrači)
create table answers (
  id            bigserial primary key,
  category_id   int  not null references categories(id) on delete cascade,
  display       text not null,
  norm          text not null,
  status        text not null default 'approved' check (status in ('approved','pending','rejected')),
  prior_weight  int  not null default 0,
  hits          bigint not null default 0,
  created_at    timestamptz not null default now(),
  unique (category_id, norm)
);
create index on answers (category_id, status);

-- Sve varijante pisanja (uključujući kanonsko ime) koje vode na isti odgovor
create table answer_aliases (
  category_id int    not null references categories(id) on delete cascade,
  alias_norm  text   not null,
  answer_id   bigint not null references answers(id) on delete cascade,
  primary key (category_id, alias_norm)
);
create index on answer_aliases (answer_id);

create table users (
  id           uuid primary key default gen_random_uuid(),
  google_sub   text unique,
  email        text unique,
  display_name text not null,
  created_at   timestamptz not null default now()
);

-- Dnevni izazov: koje kategorije i kojim redom
create table daily_games (
  edition_id int  not null references editions(id) on delete cascade,
  game_date  date not null,
  primary key (edition_id, game_date)
);
create table daily_game_categories (
  edition_id  int  not null,
  game_date   date not null,
  pos         smallint not null,
  category_id int  not null references categories(id),
  primary key (edition_id, game_date, pos),
  foreign key (edition_id, game_date) references daily_games(edition_id, game_date) on delete cascade
);

-- Jedna partija po korisniku po danu po ediciji
create table plays (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references users(id) on delete cascade,
  edition_id          int  not null references editions(id),
  game_date           date not null,
  current_pos         smallint not null default 1,
  question_started_at timestamptz not null default now(),
  started_at          timestamptz not null default now(),
  finished_at         timestamptz,
  total_km            int not null default 0,
  unique (user_id, edition_id, game_date)
);
create index on plays (edition_id, game_date, total_km desc);

create table play_answers (
  play_id      uuid not null references plays(id) on delete cascade,
  pos          smallint not null,
  category_id  int  not null references categories(id),
  raw_input    text,
  norm_input   text,
  answer_id    bigint references answers(id) on delete set null,
  status       text not null check (status in ('matched','pending','rejected','empty','late')),
  km           int  not null default 0,
  submitted_at timestamptz not null default now(),
  primary key (play_id, pos)
);
create index on play_answers (answer_id);

-- Lige s prijateljima
create table leagues (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  name       text not null,
  owner_id   uuid not null references users(id) on delete cascade,
  edition_id int  references editions(id),
  created_at timestamptz not null default now()
);
create table league_members (
  league_id uuid not null references leagues(id) on delete cascade,
  user_id   uuid not null references users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index on league_members (user_id);
