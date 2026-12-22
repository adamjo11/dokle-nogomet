-- Spremljene bingo mreže (po seedu: datum ili slucajna oznaka probne runde) - brzi start bez ucitavanja svih igraca.
create table if not exists bingo_grids (
  seed text primary key,
  grid jsonb not null,
  created_at timestamptz not null default now()
);
