-- Neogranicene runde (testiranje): uz dnevnu partiju (round 0) mogu se igrati dodatne runde sa slucajnim igracima/pitanjima.
-- Ljestvice, serije i naslovnica broje samo dnevnu partiju (round 0).
alter table career_plays add column if not exists round int not null default 0;
alter table clue_plays   add column if not exists round int not null default 0;
alter table bingo_plays  add column if not exists round int not null default 0;
alter table bingo_plays  add column if not exists seed  text;
alter table career_plays drop constraint if exists career_plays_pkey;
alter table career_plays add primary key (user_id, play_date, round);
alter table clue_plays drop constraint if exists clue_plays_pkey;
alter table clue_plays add primary key (user_id, play_date, round);
alter table bingo_plays drop constraint if exists bingo_plays_pkey;
alter table bingo_plays add primary key (user_id, play_date, round);

-- Do finala: dodatne runde koriste sintetske datume od 2100-01-01 (isti mehanizam generiranja pitanja)
create or replace function current_play(p_user uuid, p_edition text) returns plays
language plpgsql as $$
declare ed editions%rowtype; pl plays%rowtype;
begin
  select * into ed from editions where slug = p_edition;
  if not found then raise exception 'nepoznata edicija %', p_edition; end if;
  select * into pl from plays
   where user_id = p_user and edition_id = ed.id and game_date >= date '2100-01-01'
     and (started_at at time zone 'Europe/Zagreb')::date = today_hr()
   order by started_at desc limit 1;
  if found then return pl; end if;
  select * into pl from plays where user_id = p_user and edition_id = ed.id and game_date = today_hr();
  return pl;
end $$;

create or replace function start_play_current(p_user uuid, p_edition text) returns plays
language plpgsql as $$
declare pl plays%rowtype;
begin
  pl := current_play(p_user, p_edition);
  if pl.id is not null then return pl; end if;
  return start_play(p_user, p_edition);
end $$;

create or replace function new_round(p_user uuid, p_edition text) returns plays
language plpgsql as $$
declare ed editions%rowtype; pl plays%rowtype; d date; tries int := 0;
begin
  select * into ed from editions where slug = p_edition;
  if not found then raise exception 'nepoznata edicija %', p_edition; end if;
  perform start_play(p_user, p_edition);   -- osiguraj dnevnu partiju
  loop
    d := date '2100-01-01' + (random() * 36000)::int;
    exit when not exists (select 1 from plays where user_id = p_user and edition_id = ed.id and game_date = d);
    tries := tries + 1; exit when tries > 20;
  end loop;
  perform generate_daily_game(p_edition, d);
  insert into plays(user_id, edition_id, game_date) values (p_user, ed.id, d);
  select * into pl from plays where user_id = p_user and edition_id = ed.id and game_date = d;
  return pl;
end $$;

-- Serija se racuna samo do danas (sintetski datumi se ignoriraju)
create or replace function user_streak(p_user uuid, p_edition text) returns int
language sql stable as $$
  with d as (select distinct game_date from plays
              where user_id = p_user and finished_at is not null and game_date <= today_hr()
                and edition_id = (select id from editions where slug = p_edition)),
       g as (select game_date, game_date - (row_number() over (order by game_date))::int as grp from d),
       runs as (select count(*)::int n, max(game_date) last_day from g group by grp)
  select coalesce((select n from runs where last_day >= today_hr() - 1 order by last_day desc limit 1), 0)
$$;
