-- 007_sessions.sql — prave sesije (cookie nosi nasumični ID sesije, ne ID korisnika); omogućuje odjavu i istek
create table if not exists sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists sessions_user_idx on sessions (user_id);
create index if not exists sessions_exp_idx on sessions (expires_at);
