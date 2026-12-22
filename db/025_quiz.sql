-- Dnevni kvizovi činjeničnog znanja po ligama (višestruki izbor): Premier liga, HNL, Bundesliga, La Liga, Serie A, Liga prvaka.
create table if not exists quiz_questions (
  id          serial primary key,
  league      text not null check (league in ('pl','hnl','bl','la','sa','cl')),
  question    text not null,
  options     text[] not null check (cardinality(options) = 4),
  correct     smallint not null check (correct between 0 and 3),
  explanation text,
  play_date   date,                         -- null = u zajedničkom fondu, inače zakazano za taj dan
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists quiz_questions_idx on quiz_questions (league, play_date) where active;

create table if not exists quiz_plays (
  user_id             uuid not null references users(id) on delete cascade,
  league              text not null check (league in ('pl','hnl','bl','la','sa','cl')),
  play_date           date not null,
  round               int not null default 0,
  qids                int[] not null,
  answers             smallint[] not null default '{}',   -- odabrani odgovor po pitanju, -1 = isteklo vrijeme
  total_ms            int not null default 0,
  question_started_at timestamptz not null default now(),
  finished            boolean not null default false,
  finished_at         timestamptz,
  created_at          timestamptz not null default now(),
  primary key (user_id, league, play_date)
);
create index if not exists quiz_plays_date_idx on quiz_plays (play_date, league);
