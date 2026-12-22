-- 017_pyramid.sql — piramida: bodovni razredi odgovora (20..300) i cilj 1300 bodova
create or replace function km_for_share(s numeric) returns int
language sql immutable as $$
  select case when s >= 0.20  then 20  when s >= 0.10  then 40
              when s >= 0.05  then 80  when s >= 0.025 then 120
              when s >= 0.01  then 160 when s >= 0.005 then 200 else 300 end
$$;

create or replace function transport_for_km(km int) returns text
language sql immutable as $$
  select case when km >= 300 then 'hattrick' when km >= 200 then 'gol'
              when km >= 160 then 'asistencija' when km >= 120 then 'sansa'
              when km >= 80  then 'progresivan'  when km >= 40  then 'pas'
              when km > 0    then 'centrsut'     else 'stoji' end
$$;

update editions set goal_km = 1300, pending_km = 20;
alter table editions alter column pending_km set default 20;
alter table editions alter column goal_km set default 1300;
