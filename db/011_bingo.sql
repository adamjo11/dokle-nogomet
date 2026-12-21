-- Nogometni bingo: mreža 3x3 (klub/država x klub/država), u svako polje ide igrač koji zadovoljava oba uvjeta.
create table if not exists bingo_plays (
  user_id    uuid not null references users(id) on delete cascade,
  play_date  date not null,
  cells      int[] not null default '{0,0,0,0,0,0,0,0,0}',  -- id igrača po polju, 0 = prazno
  mistakes   int not null default 0,
  finished   boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, play_date)
);
create index if not exists bingo_plays_date_idx on bingo_plays (play_date);
