-- Vrijeme završetka partije (za poredak pri jednakom rezultatu) u svim novim igrama.
alter table career_plays add column if not exists finished_at timestamptz;
alter table clue_plays   add column if not exists finished_at timestamptz;
alter table bingo_plays  add column if not exists finished_at timestamptz;
