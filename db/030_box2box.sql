-- Box2Box: 3 minute, više igrača po polju, bod za svakog upisanog igrača
alter table bingo_plays add column if not exists entries jsonb not null default '{}';
alter table bingo_plays add column if not exists score int not null default 0;
alter table bingo_plays add column if not exists started_at timestamptz;
alter table bingo_plays add column if not exists last_at timestamptz;
update bingo_plays set score = cardinality(array_remove(cells, 0)), started_at = coalesce(started_at, created_at), last_at = coalesce(last_at, finished_at) where score = 0 and started_at is null;
