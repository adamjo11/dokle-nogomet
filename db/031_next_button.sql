-- 031_next_button.sql — nakon odgovora igrač mora stisnuti gumb za iduće pitanje; sat iduđeg pitanja kreće tek tada
alter table plays add column if not exists waiting boolean not null default false;
