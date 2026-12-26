-- Arhiva: prošli dani (od 23.12.2026.) mogu se igrati, ali ne ulaze u ljestvice, nizove ni statistiku.
-- Do finala: partija s archive = true. Ostale igre: round = 1 (sve ljestvice/serije i tako filtriraju round = 0).
alter table plays add column if not exists archive boolean not null default false;

create or replace function archive_start() returns date language sql immutable as $$ select date '2026-12-23' $$;

create or replace view daily_leaderboard as
 select p.edition_id, e.slug as edition, p.game_date, p.user_id, u.display_name, p.total_km, p.finished_at,
        rank() over (partition by p.edition_id, p.game_date order by p.total_km desc, p.finished_at) as place
   from plays p join users u on u.id = p.user_id join editions e on e.id = p.edition_id
  where p.finished_at is not null and not p.archive;

create or replace function user_streak(p_user uuid, p_edition text) returns int
language sql stable as $$
  with d as (select distinct game_date from plays where user_id = p_user and finished_at is not null and not archive
                and game_date <= today_hr() and edition_id = (select id from editions where slug = p_edition)),
       g as (select game_date, game_date - (row_number() over (order by game_date))::int as grp from d),
       runs as (select count(*)::int n, max(game_date) last_day from g group by grp)
  select coalesce((select n from runs where last_day >= today_hr() - 1 order by last_day desc limit 1), 0)
$$;

-- Partija za zadani datum: bez datuma današnja (kao do sada), s datumom arhivska.
create or replace function play_for(p_user uuid, p_edition text, p_date date) returns plays
language plpgsql as $$
declare ed editions%rowtype; pl plays%rowtype;
begin
  if p_date is null then return current_play(p_user, p_edition); end if;
  select * into ed from editions where slug = p_edition;
  if not found then raise exception 'nepoznata edicija %', p_edition; end if;
  select * into pl from plays where user_id = p_user and edition_id = ed.id and game_date = p_date and archive;
  return pl;
end $$;

create or replace function start_play_for(p_user uuid, p_edition text, p_date date) returns plays
language plpgsql as $$
declare ed editions%rowtype; pl plays%rowtype;
begin
  if p_date is null then return start_play_current(p_user, p_edition); end if;
  if p_date < archive_start() or p_date >= today_hr() then raise exception 'datum nije u arhivi'; end if;
  select * into ed from editions where slug = p_edition;
  if not found then raise exception 'nepoznata edicija %', p_edition; end if;
  if exists (select 1 from plays where user_id = p_user and edition_id = ed.id and game_date = p_date and not archive) then
    raise exception 'taj dan je već odigran';
  end if;
  perform generate_daily_game(p_edition, p_date);
  insert into plays(user_id, edition_id, game_date, archive) values (p_user, ed.id, p_date, true)
    on conflict (user_id, edition_id, game_date) do nothing;
  select * into pl from plays where user_id = p_user and edition_id = ed.id and game_date = p_date;
  return pl;
end $$;
