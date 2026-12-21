-- 002_functions.sql — logika igre (bodovanje i provjera rade na poslužitelju)

-- Bodovi prema udjelu odgovora u kategoriji: što rjeđe, to više koraka
create or replace function km_for_share(s numeric) returns int
language sql immutable as $$
  select case when s >= 0.20 then 25  when s >= 0.10 then 45
              when s >= 0.05 then 70  when s >= 0.025 then 100
              when s >= 0.01 then 140 else 180 end
$$;

-- Prijevozno sredstvo za prikaz (pješak ... helikopter)
create or replace function transport_for_km(km int) returns text
language sql immutable as $$
  select case when km >= 180 then 'helikopter' when km >= 140 then 'avion'
              when km >= 100 then 'vlak'      when km >= 70  then 'auto'
              when km >= 45  then 'bicikl'     when km > 0   then 'pješice' else 'stoji' end
$$;

create or replace function answer_share(p_answer bigint) returns numeric
language sql stable as $$
  select (select (prior_weight + hits)::numeric from answers where id = p_answer)
       / nullif((select sum(prior_weight + hits) from answers
                  where status = 'approved'
                    and category_id = (select category_id from answers where id = p_answer)), 0)
$$;

-- Točan ili približan (tipfeleri) pogodak; vraća answer_id ili null
create or replace function match_answer(p_cat int, p_norm text) returns bigint
language plpgsql stable as $$
declare r bigint; maxd int;
begin
  select answer_id into r from answer_aliases where category_id = p_cat and alias_norm = p_norm;
  if r is not null then return r; end if;
  maxd := case when length(p_norm) > 8 then 2 when length(p_norm) > 4 then 1 else 0 end;
  if maxd = 0 then return null; end if;
  select al.answer_id into r
    from answer_aliases al join answers a on a.id = al.answer_id
   where al.category_id = p_cat and a.status <> 'rejected'
     and abs(length(al.alias_norm) - length(p_norm)) <= maxd
     and levenshtein(al.alias_norm, p_norm) <= maxd
   order by levenshtein(al.alias_norm, p_norm), (a.prior_weight + a.hits) desc
   limit 1;
  return r;
end $$;

create or replace function today_hr() returns date
language sql stable as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

-- Generira dnevni izazov (deterministično po datumu); idempotentno
create or replace function generate_daily_game(p_edition text, p_date date) returns void
language plpgsql as $$
declare ed editions%rowtype; n int;
begin
  select * into ed from editions where slug = p_edition;
  if not found then raise exception 'nepoznata edicija %', p_edition; end if;
  insert into daily_games(edition_id, game_date) values (ed.id, p_date) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    insert into daily_game_categories(edition_id, game_date, pos, category_id)
    select ed.id, p_date, row_number() over (order by md5(p_date::text || c.id::text))::smallint, c.id
      from categories c
     where c.edition_id = ed.id and c.active
     order by md5(p_date::text || c.id::text)
     limit ed.questions_per_day;
  end if;
end $$;

-- Početak (ili nastavak) današnje partije. Ponovno otvaranje NE resetira sat.
create or replace function start_play(p_user uuid, p_edition text) returns plays
language plpgsql as $$
declare ed editions%rowtype; d date := today_hr(); pl plays%rowtype;
begin
  select * into ed from editions where slug = p_edition;
  if not found then raise exception 'nepoznata edicija %', p_edition; end if;
  perform generate_daily_game(p_edition, d);
  insert into plays(user_id, edition_id, game_date) values (p_user, ed.id, d)
    on conflict (user_id, edition_id, game_date) do nothing;
  select * into pl from plays where user_id = p_user and edition_id = ed.id and game_date = d;
  return pl;
end $$;

create or replace function current_question(p_play uuid)
returns table(pos smallint, category text, seconds_left int, finished boolean, total_km int)
language sql stable as $$
  select p.current_pos, c.name,
         greatest(0, ceil(e.seconds_per_q - extract(epoch from (now() - p.question_started_at)))::int),
         p.finished_at is not null, p.total_km
    from plays p
    join editions e on e.id = p.edition_id
    left join daily_game_categories d
           on d.edition_id = p.edition_id and d.game_date = p.game_date and d.pos = p.current_pos
    left join categories c on c.id = d.category_id
   where p.id = p_play
$$;

-- Predaja odgovora za trenutno pitanje
create or replace function submit_answer(p_play uuid, p_raw text)
returns table(o_pos smallint, o_status text, o_km int, o_answer text, o_total_km int, o_finished boolean)
language plpgsql as $$
declare
  pl plays%rowtype; ed editions%rowtype; a answers%rowtype;
  cat int; n text; aid bigint; k int := 0; st text; elapsed numeric; nq int; fin boolean := false;
begin
  select * into pl from plays where id = p_play for update;
  if not found then raise exception 'partija ne postoji'; end if;
  if pl.finished_at is not null then raise exception 'partija je završena'; end if;
  select * into ed from editions where id = pl.edition_id;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = pl.current_pos;
  select count(*) into nq from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date;

  elapsed := extract(epoch from (now() - pl.question_started_at));
  n := left(norm_text(p_raw), 60);

  if n = '' then st := 'empty';
  elsif elapsed > ed.seconds_per_q + 3 then st := 'late';   -- 3 s tolerancije za mrežu
  else
    aid := match_answer(cat, n);
    if aid is null and length(n) >= 2 then
      insert into answers(category_id, display, norm, status)
        values (cat, left(btrim(p_raw), 60), n, 'pending')
        on conflict (category_id, norm) do nothing returning id into aid;
      if aid is null then select id into aid from answers where category_id = cat and norm = n; end if;
      insert into answer_aliases values (cat, n, aid) on conflict do nothing;
    end if;
    if aid is null then st := 'empty';
    else
      select * into a from answers where id = aid;
      if a.status = 'approved' then st := 'matched'; k := km_for_share(answer_share(aid));
      elsif a.status = 'pending' then st := 'pending'; k := ed.pending_km;
      else st := 'rejected'; k := 0; end if;
      update answers set hits = hits + 1 where id = aid;   -- poslije bodovanja, da odgovor ne pomaže sam sebi
    end if;
  end if;

  insert into play_answers(play_id, pos, category_id, raw_input, norm_input, answer_id, status, km)
    values (pl.id, pl.current_pos, cat, left(p_raw, 200), n, aid, st, k);

  fin := pl.current_pos >= nq;
  update plays set total_km = total_km + k,
         current_pos = case when fin then current_pos else current_pos + 1 end,
         question_started_at = now(),
         finished_at = case when fin then now() end
   where id = pl.id;

  return query select pl.current_pos, st, k, a.display, pl.total_km + k, fin;
end $$;

-- ---------- Moderacija odgovora koji nisu bili na popisu ----------
create or replace function recompute_totals() returns void language sql as $$
  update plays p set total_km = coalesce((select sum(km) from play_answers x where x.play_id = p.id), 0)
$$;

-- Odobri novi odgovor ili ga spoji s postojećim (p_merge_into) kao varijantu pisanja
create or replace function approve_answer(p_answer bigint, p_merge_into bigint default null) returns void
language plpgsql as $$
begin
  if p_merge_into is not null then
    update answer_aliases set answer_id = p_merge_into where answer_id = p_answer;
    update play_answers set answer_id = p_merge_into, status = 'matched' where answer_id = p_answer;
    update answers set hits = hits + (select hits from answers where id = p_answer) where id = p_merge_into;
    delete from answers where id = p_answer;
    update play_answers set km = km_for_share(answer_share(p_merge_into))
     where answer_id = p_merge_into and status = 'matched';
  else
    update answers set status = 'approved', prior_weight = greatest(prior_weight, 1) where id = p_answer;
    update play_answers set status = 'matched', km = km_for_share(answer_share(p_answer))
     where answer_id = p_answer and status = 'pending';
  end if;
  perform recompute_totals();
end $$;

create or replace function reject_answer(p_answer bigint) returns void
language plpgsql as $$
begin
  update answers set status = 'rejected' where id = p_answer;
  update play_answers set status = 'rejected', km = 0 where answer_id = p_answer;
  perform recompute_totals();
end $$;

-- ---------- Ljestvice, lige, streak ----------
create view daily_leaderboard as
select p.edition_id, e.slug as edition, p.game_date, p.user_id, u.display_name, p.total_km, p.finished_at,
       rank() over (partition by p.edition_id, p.game_date order by p.total_km desc, p.finished_at) as place
  from plays p join users u on u.id = p.user_id join editions e on e.id = p.edition_id
 where p.finished_at is not null;

create view league_daily_leaderboard as
select l.id as league_id, l.name as league, p.game_date, u.display_name, p.total_km,
       rank() over (partition by l.id, p.game_date order by p.total_km desc, p.finished_at) as place
  from leagues l
  join league_members m on m.league_id = l.id
  join plays p on p.user_id = m.user_id and (l.edition_id is null or p.edition_id = l.edition_id)
  join users u on u.id = p.user_id
 where p.finished_at is not null;

create or replace function create_league(p_owner uuid, p_name text, p_edition text default null) returns text
language plpgsql as $$
declare c text; ed int;
begin
  if p_edition is not null then select id into ed from editions where slug = p_edition; end if;
  loop
    c := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from leagues where code = c);
  end loop;
  insert into leagues(code, name, owner_id, edition_id) values (c, left(p_name, 60), p_owner, ed);
  insert into league_members select id, p_owner from leagues where code = c;
  return c;
end $$;

create or replace function join_league(p_user uuid, p_code text) returns uuid
language plpgsql as $$
declare lid uuid;
begin
  select id into lid from leagues where code = upper(btrim(p_code));
  if lid is null then raise exception 'liga ne postoji'; end if;
  insert into league_members(league_id, user_id) values (lid, p_user) on conflict do nothing;
  return lid;
end $$;

-- Trenutni niz uzastopnih dana (računa se ako je zadnja završena partija danas ili jučer)
create or replace function user_streak(p_user uuid, p_edition text) returns int
language sql stable as $$
  with d as (select distinct game_date from plays
              where user_id = p_user and finished_at is not null
                and edition_id = (select id from editions where slug = p_edition)),
       g as (select game_date, game_date - (row_number() over (order by game_date))::int as grp from d),
       runs as (select count(*)::int n, max(game_date) last_day from g group by grp)
  select coalesce((select n from runs where last_day >= today_hr() - 1 order by last_day desc limit 1), 0)
$$;

-- ---------- Pomoćne funkcije za unos sadržaja ----------
create or replace function add_category(p_edition text, p_slug text, p_name text) returns int
language sql as $$
  insert into categories(edition_id, slug, name)
  select id, p_slug, p_name from editions where slug = p_edition
  on conflict (edition_id, slug) do update set name = excluded.name
  returning id
$$;

create or replace function add_answer(p_edition text, p_cat text, p_display text, p_aliases text[], p_weight int)
returns bigint language plpgsql as $$
declare cid int; aid bigint; al text;
begin
  select c.id into cid from categories c join editions e on e.id = c.edition_id
   where e.slug = p_edition and c.slug = p_cat;
  if cid is null then raise exception 'nepoznata kategorija %/%', p_edition, p_cat; end if;
  insert into answers(category_id, display, norm, prior_weight)
    values (cid, p_display, norm_text(p_display), p_weight)
    on conflict (category_id, norm) do update set display = excluded.display, prior_weight = excluded.prior_weight
    returning id into aid;
  insert into answer_aliases values (cid, norm_text(p_display), aid) on conflict do nothing;
  foreach al in array coalesce(p_aliases, '{}') loop
    insert into answer_aliases values (cid, norm_text(al), aid) on conflict do nothing;
  end loop;
  return aid;
end $$;
