-- ===== 001_schema.sql =====
-- 001_schema.sql — tablice za dnevnu kviz igru (PostgreSQL 14+)
create extension if not exists unaccent;
create extension if not exists fuzzystrmatch;   -- levenshtein()

-- Normalizacija: mala slova, bez dijakritika (č,ć,š,ž,đ), samo slova/brojke/razmaci
create or replace function norm_text(t text) returns text
language sql immutable parallel safe as $$
  select btrim(regexp_replace(regexp_replace(
           lower(unaccent('unaccent'::regdictionary, translate(coalesce(t,''), 'đĐ', 'dD'))),
           '[^a-z0-9]+', ' ', 'g'), '\s+', ' ', 'g'))
$$;

-- Edicije: ista igra, različite teme (nogomet, geometrija, ...)
create table editions (
  id                 serial primary key,
  slug               text not null unique,
  name               text not null,
  goal_km            int  not null default 1000,
  seconds_per_q      int  not null default 25,
  questions_per_day  int  not null default 8,
  pending_km         int  not null default 120   -- privremeni bodovi za nepoznat odgovor
);

create table categories (
  id          serial primary key,
  edition_id  int  not null references editions(id) on delete cascade,
  slug        text not null,
  name        text not null,
  active      boolean not null default true,
  unique (edition_id, slug)
);

-- Odgovori po kategoriji. weight = prior_weight (početna procjena) + hits (stvarni igrači)
create table answers (
  id            bigserial primary key,
  category_id   int  not null references categories(id) on delete cascade,
  display       text not null,
  norm          text not null,
  status        text not null default 'approved' check (status in ('approved','pending','rejected')),
  prior_weight  int  not null default 0,
  hits          bigint not null default 0,
  created_at    timestamptz not null default now(),
  unique (category_id, norm)
);
create index on answers (category_id, status);

-- Sve varijante pisanja (uključujući kanonsko ime) koje vode na isti odgovor
create table answer_aliases (
  category_id int    not null references categories(id) on delete cascade,
  alias_norm  text   not null,
  answer_id   bigint not null references answers(id) on delete cascade,
  primary key (category_id, alias_norm)
);
create index on answer_aliases (answer_id);

create table users (
  id           uuid primary key default gen_random_uuid(),
  google_sub   text unique,
  email        text unique,
  display_name text not null,
  created_at   timestamptz not null default now()
);

-- Dnevni izazov: koje kategorije i kojim redom
create table daily_games (
  edition_id int  not null references editions(id) on delete cascade,
  game_date  date not null,
  primary key (edition_id, game_date)
);
create table daily_game_categories (
  edition_id  int  not null,
  game_date   date not null,
  pos         smallint not null,
  category_id int  not null references categories(id),
  primary key (edition_id, game_date, pos),
  foreign key (edition_id, game_date) references daily_games(edition_id, game_date) on delete cascade
);

-- Jedna partija po korisniku po danu po ediciji
create table plays (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references users(id) on delete cascade,
  edition_id          int  not null references editions(id),
  game_date           date not null,
  current_pos         smallint not null default 1,
  question_started_at timestamptz not null default now(),
  started_at          timestamptz not null default now(),
  finished_at         timestamptz,
  total_km            int not null default 0,
  unique (user_id, edition_id, game_date)
);
create index on plays (edition_id, game_date, total_km desc);

create table play_answers (
  play_id      uuid not null references plays(id) on delete cascade,
  pos          smallint not null,
  category_id  int  not null references categories(id),
  raw_input    text,
  norm_input   text,
  answer_id    bigint references answers(id) on delete set null,
  status       text not null check (status in ('matched','pending','rejected','empty','late')),
  km           int  not null default 0,
  submitted_at timestamptz not null default now(),
  primary key (play_id, pos)
);
create index on play_answers (answer_id);

-- Lige s prijateljima
create table leagues (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  name       text not null,
  owner_id   uuid not null references users(id) on delete cascade,
  edition_id int  references editions(id),
  created_at timestamptz not null default now()
);
create table league_members (
  league_id uuid not null references leagues(id) on delete cascade,
  user_id   uuid not null references users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index on league_members (user_id);

-- ===== 002_functions.sql =====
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

-- ===== 003_seed.sql =====
-- 003_seed.sql — edicije, kategorije i početni popis odgovora (generirano)
-- prior_weight = procjena čestine (Zipf); s vremenom ga nadjačavaju stvarni odgovori igrača.
-- Napomena: dijakritike u prikazu ručno pregledati prije lansiranja.
insert into editions(slug,name) values ('nogomet','Do finala (nogomet)') on conflict (slug) do nothing;
select add_category('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Hrvatski nogometaš (sadašnji ili bivši)');
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Luka Modrić',array['modric','luka modric'],1000);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Davor Šuker',array['suker','davor suker'],536);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Mandžukić',array['mandzukic'],372);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Rakitić',array['rakitic'],287);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Perišić',array['perisic'],235);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Kramarić',array['kramaric'],199);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Gvardiol',array['gvardiol'],174);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Boban',array['boban'],154);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Prosinecki',array['prosinecki'],138);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Srna',array['srna'],126);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Vida',array['vida'],116);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Lovren',array['lovren'],107);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Brozović',array['brozovic'],99);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Kovačić',array['kovacic'],93);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Olić',array['olic'],87);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Eduardo',array['eduardo'],82);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Ćorluka',array['corluka'],78);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Jarni',array['jarni'],74);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Asanović',array['asanovic'],71);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Stanić',array['stanic'],67);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Soldo',array['soldo'],65);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Šimunić',array['simunic'],62);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Livaja',array['livaja'],59);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Pjaca',array['pjaca'],57);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Budimir',array['budimir'],55);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Majer',array['majer'],53);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Sosa',array['sosa'],51);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Pašalić',array['pasalic'],50);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Juranović',array['juranovic'],48);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Ivanušec',array['ivanusec'],47);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Kovač',array['kovac'],45);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Bilić',array['bilic'],44);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Pletikosa',array['pletikosa'],43);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Subašić',array['subasic'],42);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Livaković',array['livakovic'],41);
select add_answer('nogomet','hrvatski-nogometas-sadasnji-ili-bivsi','Boksić',array['bokšić','boksic'],40);
select add_category('nogomet','svjetski-nogometni-klub','Svjetski nogometni klub');
select add_answer('nogomet','svjetski-nogometni-klub','Real Madrid',array['real madrid','real'],1000);
select add_answer('nogomet','svjetski-nogometni-klub','Barcelona',array['barcelona','barca'],536);
select add_answer('nogomet','svjetski-nogometni-klub','Bayern München',array['bayern','bayern munchen'],372);
select add_answer('nogomet','svjetski-nogometni-klub','Manchester United',array['manchester united','man united'],287);
select add_answer('nogomet','svjetski-nogometni-klub','Liverpool',array['liverpool'],235);
select add_answer('nogomet','svjetski-nogometni-klub','Juventus',array['juventus'],199);
select add_answer('nogomet','svjetski-nogometni-klub','AC Milan',array['milan','ac milan'],174);
select add_answer('nogomet','svjetski-nogometni-klub','Chelsea',array['chelsea'],154);
select add_answer('nogomet','svjetski-nogometni-klub','Arsenal',array['arsenal'],138);
select add_answer('nogomet','svjetski-nogometni-klub','Paris Saint Germain',array['psg','paris saint germain'],126);
select add_answer('nogomet','svjetski-nogometni-klub','Inter',array['inter'],116);
select add_answer('nogomet','svjetski-nogometni-klub','Manchester City',array['manchester city','man city'],107);
select add_answer('nogomet','svjetski-nogometni-klub','Atlético Madrid',array['atletico madrid','atletico'],99);
select add_answer('nogomet','svjetski-nogometni-klub','Borussia Dortmund',array['borussia dortmund','dortmund'],93);
select add_answer('nogomet','svjetski-nogometni-klub','Ajax',array['ajax'],87);
select add_answer('nogomet','svjetski-nogometni-klub','Porto',array['porto'],82);
select add_answer('nogomet','svjetski-nogometni-klub','Benfica',array['benfica'],78);
select add_answer('nogomet','svjetski-nogometni-klub','Napoli',array['napoli'],74);
select add_answer('nogomet','svjetski-nogometni-klub','Roma',array['roma'],71);
select add_answer('nogomet','svjetski-nogometni-klub','Tottenham',array['tottenham'],67);
select add_answer('nogomet','svjetski-nogometni-klub','Celtic',array['celtic'],65);
select add_answer('nogomet','svjetski-nogometni-klub','Galatasaray',array['galatasaray'],62);
select add_answer('nogomet','svjetski-nogometni-klub','Sevilla',array['sevilla'],59);
select add_answer('nogomet','svjetski-nogometni-klub','Valencia',array['valencia'],57);
select add_answer('nogomet','svjetski-nogometni-klub','Leverkusen',array['leverkusen'],55);
select add_answer('nogomet','svjetski-nogometni-klub','Lazio',array['lazio'],53);
select add_answer('nogomet','svjetski-nogometni-klub','Everton',array['everton'],51);
select add_answer('nogomet','svjetski-nogometni-klub','Olympiacos',array['olympiacos'],50);
select add_answer('nogomet','svjetski-nogometni-klub','Sporting',array['sporting'],48);
select add_answer('nogomet','svjetski-nogometni-klub','Villarreal',array['villarreal'],47);
select add_category('nogomet','hrvatski-klub','Hrvatski klub');
select add_answer('nogomet','hrvatski-klub','Dinamo',array['dinamo','gnk dinamo'],1000);
select add_answer('nogomet','hrvatski-klub','Hajduk',array['hajduk'],536);
select add_answer('nogomet','hrvatski-klub','Rijeka',array['rijeka'],372);
select add_answer('nogomet','hrvatski-klub','Osijek',array['osijek'],287);
select add_answer('nogomet','hrvatski-klub','Lokomotiva',array['lokomotiva'],235);
select add_answer('nogomet','hrvatski-klub','Istra 1961',array['istra 1961','istra'],199);
select add_answer('nogomet','hrvatski-klub','Velika Gorica',array['gorica','velika gorica'],174);
select add_answer('nogomet','hrvatski-klub','Slaven Belupo',array['slaven belupo','slaven'],154);
select add_answer('nogomet','hrvatski-klub','Varaždin',array['varazdin'],138);
select add_answer('nogomet','hrvatski-klub','Cibalia',array['cibalia'],126);
select add_answer('nogomet','hrvatski-klub','Zagreb',array['zagreb'],116);
select add_answer('nogomet','hrvatski-klub','Inter Zaprešić',array['inter zapresic'],107);
select add_answer('nogomet','hrvatski-klub','Šibenik',array['sibenik'],99);
select add_answer('nogomet','hrvatski-klub','Zadar',array['zadar'],93);
select add_answer('nogomet','hrvatski-klub','Split',array['split'],87);
select add_answer('nogomet','hrvatski-klub','Pula',array['pula'],82);
select add_answer('nogomet','hrvatski-klub','Međimurje',array['cakovec','medjimurje'],78);
select add_answer('nogomet','hrvatski-klub','Kamen Ingrad',array['kamen ingrad'],74);
select add_answer('nogomet','hrvatski-klub','Vukovar 1991',array['vukovar 1991'],71);
select add_category('nogomet','nogometni-trener','Nogometni trener');
select add_answer('nogomet','nogometni-trener','Guardiola',array['guardiola'],1000);
select add_answer('nogomet','nogometni-trener','Mourinho',array['mourinho'],536);
select add_answer('nogomet','nogometni-trener','Klopp',array['klopp'],372);
select add_answer('nogomet','nogometni-trener','Ancelotti',array['ancelotti'],287);
select add_answer('nogomet','nogometni-trener','Alex Ferguson',array['ferguson','alex ferguson'],235);
select add_answer('nogomet','nogometni-trener','Zidane',array['zidane'],199);
select add_answer('nogomet','nogometni-trener','Zlatko Dalić',array['dalic','zlatko dalic'],174);
select add_answer('nogomet','nogometni-trener','Wenger',array['wenger'],154);
select add_answer('nogomet','nogometni-trener','Simeone',array['simeone'],138);
select add_answer('nogomet','nogometni-trener','Conte',array['conte'],126);
select add_answer('nogomet','nogometni-trener','Miroslav Blažević',array['blazevic','miroslav blazevic'],116);
select add_answer('nogomet','nogometni-trener','Slaven Bilić',array['bilic','slaven bilic'],107);
select add_answer('nogomet','nogometni-trener','Arteta',array['arteta'],99);
select add_answer('nogomet','nogometni-trener','Tuchel',array['tuchel'],93);
select add_answer('nogomet','nogometni-trener','Flick',array['flick'],87);
select add_answer('nogomet','nogometni-trener','Xavi',array['xavi'],82);
select add_answer('nogomet','nogometni-trener','Ten Hag',array['ten hag'],78);
select add_answer('nogomet','nogometni-trener','Pochettino',array['pochettino'],74);
select add_answer('nogomet','nogometni-trener','Del Bosque',array['del bosque'],71);
select add_answer('nogomet','nogometni-trener','Joachim Löw',array['low','joachim low'],67);
select add_answer('nogomet','nogometni-trener','Capello',array['capello'],65);
select add_answer('nogomet','nogometni-trener','Scolari',array['scolari'],62);
select add_answer('nogomet','nogometni-trener','Sacchi',array['sacchi'],59);
select add_answer('nogomet','nogometni-trener','Čačić',array['cacic'],57);
select add_answer('nogomet','nogometni-trener','Niko Kovač',array['kovac','niko kovac'],55);
select add_answer('nogomet','nogometni-trener','Jozić',array['jozic'],53);
select add_answer('nogomet','nogometni-trener','Mancini',array['mancini'],51);
select add_category('nogomet','nogometni-stadion','Nogometni stadion');
select add_answer('nogomet','nogometni-stadion','Maksimir',array['maksimir'],1000);
select add_answer('nogomet','nogometni-stadion','Camp Nou',array['camp nou'],536);
select add_answer('nogomet','nogometni-stadion','Santiago Bernabéu',array['bernabeu','santiago bernabeu'],372);
select add_answer('nogomet','nogometni-stadion','Old Trafford',array['old trafford'],287);
select add_answer('nogomet','nogometni-stadion','Anfield',array['anfield'],235);
select add_answer('nogomet','nogometni-stadion','Wembley',array['wembley'],199);
select add_answer('nogomet','nogometni-stadion','San Siro',array['san siro'],174);
select add_answer('nogomet','nogometni-stadion','Allianz Arena',array['allianz arena'],154);
select add_answer('nogomet','nogometni-stadion','Poljud',array['poljud'],138);
select add_answer('nogomet','nogometni-stadion','Stamford Bridge',array['stamford bridge'],126);
select add_answer('nogomet','nogometni-stadion','Emirates',array['emirates'],116);
select add_answer('nogomet','nogometni-stadion','Etihad',array['etihad'],107);
select add_answer('nogomet','nogometni-stadion','Signal Iduna Park',array['signal iduna park','westfalenstadion'],99);
select add_answer('nogomet','nogometni-stadion','Maracanã',array['maracana'],93);
select add_answer('nogomet','nogometni-stadion','Olimpico',array['olimpico'],87);
select add_answer('nogomet','nogometni-stadion','Stade de France',array['stade de france'],82);
select add_answer('nogomet','nogometni-stadion','Kantrida',array['kantrida'],78);
select add_answer('nogomet','nogometni-stadion','Opus Arena',array['opus arena'],74);
select add_answer('nogomet','nogometni-stadion','Gradski vrt',array['gradski vrt'],71);
select add_answer('nogomet','nogometni-stadion','Rujevica',array['rujevica'],67);
select add_answer('nogomet','nogometni-stadion','Bombonera',array['bombonera'],65);
select add_answer('nogomet','nogometni-stadion','Azteca',array['azteca'],62);
select add_answer('nogomet','nogometni-stadion','Lužniki',array['luzniki'],59);
select add_answer('nogomet','nogometni-stadion','Parc des Princes',array['parc des princes'],57);
select add_answer('nogomet','nogometni-stadion','Mestalla',array['mestalla'],55);
select add_answer('nogomet','nogometni-stadion','Johan Cruyff Arena',array['johan cruyff arena'],53);
select add_answer('nogomet','nogometni-stadion','Hampden Park',array['hampden park'],51);
select add_category('nogomet','nogometna-reprezentacija','Nogometna reprezentacija');
select add_answer('nogomet','nogometna-reprezentacija','Brazil',array['brazil'],1000);
select add_answer('nogomet','nogometna-reprezentacija','Njemačka',array['njemacka'],536);
select add_answer('nogomet','nogometna-reprezentacija','Argentina',array['argentina'],372);
select add_answer('nogomet','nogometna-reprezentacija','Francuska',array['francuska'],287);
select add_answer('nogomet','nogometna-reprezentacija','Italija',array['italija'],235);
select add_answer('nogomet','nogometna-reprezentacija','Španjolska',array['spanjolska'],199);
select add_answer('nogomet','nogometna-reprezentacija','Engleska',array['engleska'],174);
select add_answer('nogomet','nogometna-reprezentacija','Hrvatska',array['hrvatska'],154);
select add_answer('nogomet','nogometna-reprezentacija','Nizozemska',array['nizozemska'],138);
select add_answer('nogomet','nogometna-reprezentacija','Portugal',array['portugal'],126);
select add_answer('nogomet','nogometna-reprezentacija','Urugvaj',array['urugvaj'],116);
select add_answer('nogomet','nogometna-reprezentacija','Belgija',array['belgija'],107);
select add_answer('nogomet','nogometna-reprezentacija','Maroko',array['maroko'],99);
select add_answer('nogomet','nogometna-reprezentacija','Japan',array['japan'],93);
select add_answer('nogomet','nogometna-reprezentacija','Južna Koreja',array['juzna koreja'],87);
select add_answer('nogomet','nogometna-reprezentacija','Danska',array['danska'],82);
select add_answer('nogomet','nogometna-reprezentacija','Nigerija',array['nigerija'],78);
select add_answer('nogomet','nogometna-reprezentacija','Kamerun',array['kamerun'],74);
select add_answer('nogomet','nogometna-reprezentacija','Gana',array['gana'],71);
select add_answer('nogomet','nogometna-reprezentacija','Meksiko',array['meksiko'],67);
select add_answer('nogomet','nogometna-reprezentacija','Kolumbija',array['kolumbija'],65);
select add_answer('nogomet','nogometna-reprezentacija','Čile',array['cile'],62);
select add_answer('nogomet','nogometna-reprezentacija','Turska',array['turska'],59);
select add_answer('nogomet','nogometna-reprezentacija','Švedska',array['svedska'],57);
select add_answer('nogomet','nogometna-reprezentacija','Srbija',array['srbija'],55);
select add_answer('nogomet','nogometna-reprezentacija','Poljska',array['poljska'],53);
select add_answer('nogomet','nogometna-reprezentacija','Švicarska',array['svicarska'],51);
select add_answer('nogomet','nogometna-reprezentacija','Senegal',array['senegal'],50);
select add_answer('nogomet','nogometna-reprezentacija','Australija',array['australija'],48);
select add_answer('nogomet','nogometna-reprezentacija','Island',array['island'],47);
select add_answer('nogomet','nogometna-reprezentacija','Wales',array['wales'],45);
select add_answer('nogomet','nogometna-reprezentacija','Slovenija',array['slovenija'],44);
select add_answer('nogomet','nogometna-reprezentacija','Bosna i Hercegovina',array['bih','bosna i hercegovina'],43);
select add_category('nogomet','nogometni-pojam','Nogometni pojam');
select add_answer('nogomet','nogometni-pojam','Gol',array['gol'],1000);
select add_answer('nogomet','nogometni-pojam','Jedanaesterac',array['penal','jedanaesterac'],536);
select add_answer('nogomet','nogometni-pojam','Kutni udarac',array['korner','kutni udarac'],372);
select add_answer('nogomet','nogometni-pojam','Zaleđe',array['zaledje','offside'],287);
select add_answer('nogomet','nogometni-pojam','Faul',array['faul'],235);
select add_answer('nogomet','nogometni-pojam','Žuti karton',array['zuti karton'],199);
select add_answer('nogomet','nogometni-pojam','Crveni karton',array['crveni karton'],174);
select add_answer('nogomet','nogometni-pojam','Sudac',array['sudac'],154);
select add_answer('nogomet','nogometni-pojam','Vratar',array['vratar'],138);
select add_answer('nogomet','nogometni-pojam','Napadač',array['napadac'],126);
select add_answer('nogomet','nogometni-pojam','Branič',array['branic'],116);
select add_answer('nogomet','nogometni-pojam','Vezni',array['vezni'],107);
select add_answer('nogomet','nogometni-pojam','Aut',array['aut'],99);
select add_answer('nogomet','nogometni-pojam','Slobodni udarac',array['slobodni udarac'],93);
select add_answer('nogomet','nogometni-pojam','VAR',array['var'],87);
select add_answer('nogomet','nogometni-pojam','Asistencija',array['asistencija'],82);
select add_answer('nogomet','nogometni-pojam','Izmjena',array['izmjena'],78);
select add_answer('nogomet','nogometni-pojam','Produžeci',array['produzeci'],74);
select add_answer('nogomet','nogometni-pojam','Dribling',array['dribling'],71);
select add_answer('nogomet','nogometni-pojam','Skok',array['skok'],67);
select add_answer('nogomet','nogometni-pojam','Nadoknada',array['nadoknada'],65);
select add_answer('nogomet','nogometni-pojam','Derbi',array['derbi'],62);
select add_answer('nogomet','nogometni-pojam','Hat trick',array['hat trick','hat-trick'],59);
select add_answer('nogomet','nogometni-pojam','Tiki taka',array['tiki taka'],57);
select add_answer('nogomet','nogometni-pojam','Šut',array['sut'],55);
select add_answer('nogomet','nogometni-pojam','Pas',array['pas'],53);
select add_answer('nogomet','nogometni-pojam','Prekršaj',array['prekrsaj'],51);
select add_answer('nogomet','nogometni-pojam','Poluvrijeme',array['poluvrijeme'],50);
select add_answer('nogomet','nogometni-pojam','Kontra',array['kontra'],48);
select add_answer('nogomet','nogometni-pojam','Pressing',array['pressing'],47);
select add_category('nogomet','proizvodac-nogometne-opreme','Proizvođač nogometne opreme');
select add_answer('nogomet','proizvodac-nogometne-opreme','Nike',array['nike'],1000);
select add_answer('nogomet','proizvodac-nogometne-opreme','Adidas',array['adidas'],536);
select add_answer('nogomet','proizvodac-nogometne-opreme','Puma',array['puma'],372);
select add_answer('nogomet','proizvodac-nogometne-opreme','Umbro',array['umbro'],287);
select add_answer('nogomet','proizvodac-nogometne-opreme','Kappa',array['kappa'],235);
select add_answer('nogomet','proizvodac-nogometne-opreme','Joma',array['joma'],199);
select add_answer('nogomet','proizvodac-nogometne-opreme','Macron',array['macron'],174);
select add_answer('nogomet','proizvodac-nogometne-opreme','New Balance',array['new balance'],154);
select add_answer('nogomet','proizvodac-nogometne-opreme','Under Armour',array['under armour'],138);
select add_answer('nogomet','proizvodac-nogometne-opreme','Hummel',array['hummel'],126);
select add_answer('nogomet','proizvodac-nogometne-opreme','Lotto',array['lotto'],116);
select add_answer('nogomet','proizvodac-nogometne-opreme','Diadora',array['diadora'],107);
select add_answer('nogomet','proizvodac-nogometne-opreme','Errea',array['errea'],99);
select add_answer('nogomet','proizvodac-nogometne-opreme','Kelme',array['kelme'],93);
select add_answer('nogomet','proizvodac-nogometne-opreme','Jako',array['jako'],87);
select add_answer('nogomet','proizvodac-nogometne-opreme','Uhlsport',array['uhlsport'],82);
select add_answer('nogomet','proizvodac-nogometne-opreme','Mizuno',array['mizuno'],78);
select add_answer('nogomet','proizvodac-nogometne-opreme','Select',array['select'],74);
select add_answer('nogomet','proizvodac-nogometne-opreme','Mitre',array['mitre'],71);
select add_answer('nogomet','proizvodac-nogometne-opreme','Reebok',array['reebok'],67);
select add_answer('nogomet','proizvodac-nogometne-opreme','Admiral',array['admiral'],65);
select add_answer('nogomet','proizvodac-nogometne-opreme','Castore',array['castore'],62);
select add_answer('nogomet','proizvodac-nogometne-opreme','Le Coq Sportif',array['le coq sportif'],59);
select add_answer('nogomet','proizvodac-nogometne-opreme','Errea',array['erreà'],57);
insert into editions(slug,name) values ('geometrija','Oblici (geometrija)') on conflict (slug) do nothing;
select add_category('geometrija','geometrijski-lik','Geometrijski lik');
select add_answer('geometrija','geometrijski-lik','Krug',array['krug'],1000);
select add_answer('geometrija','geometrijski-lik','Kvadrat',array['kvadrat'],536);
select add_answer('geometrija','geometrijski-lik','Trokut',array['trokut'],372);
select add_answer('geometrija','geometrijski-lik','Pravokutnik',array['pravokutnik'],287);
select add_answer('geometrija','geometrijski-lik','Romb',array['romb'],235);
select add_answer('geometrija','geometrijski-lik','Trapez',array['trapez'],199);
select add_answer('geometrija','geometrijski-lik','Paralelogram',array['paralelogram'],174);
select add_answer('geometrija','geometrijski-lik','Peterokut',array['peterokut'],154);
select add_answer('geometrija','geometrijski-lik','Šesterokut',array['sesterokut'],138);
select add_answer('geometrija','geometrijski-lik','Elipsa',array['elipsa'],126);
select add_answer('geometrija','geometrijski-lik','Deltoid',array['deltoid'],116);
select add_answer('geometrija','geometrijski-lik','Osmerokut',array['osmerokut'],107);
select add_answer('geometrija','geometrijski-lik','Kružni isječak',array['kruzni isjecak'],99);
select add_answer('geometrija','geometrijski-lik','Kružni vijenac',array['kruzni vijenac'],93);
select add_answer('geometrija','geometrijski-lik','Sedmerokut',array['sedmerokut'],87);
select add_answer('geometrija','geometrijski-lik','Deveterokut',array['deveterokut'],82);
select add_category('geometrija','geometrijsko-tijelo','Geometrijsko tijelo');
select add_answer('geometrija','geometrijsko-tijelo','Kocka',array['kocka'],1000);
select add_answer('geometrija','geometrijsko-tijelo','Kugla',array['kugla'],536);
select add_answer('geometrija','geometrijsko-tijelo','Valjak',array['valjak'],372);
select add_answer('geometrija','geometrijsko-tijelo','Stožac',array['stozac'],287);
select add_answer('geometrija','geometrijsko-tijelo','Piramida',array['piramida'],235);
select add_answer('geometrija','geometrijsko-tijelo','Kvadar',array['kvadar'],199);
select add_answer('geometrija','geometrijsko-tijelo','Prizma',array['prizma'],174);
select add_answer('geometrija','geometrijsko-tijelo','Torus',array['torus'],154);
select add_answer('geometrija','geometrijsko-tijelo','Tetraedar',array['tetraedar'],138);
select add_answer('geometrija','geometrijsko-tijelo','Oktaedar',array['oktaedar'],126);
select add_answer('geometrija','geometrijsko-tijelo','Dodekaedar',array['dodekaedar'],116);
select add_answer('geometrija','geometrijsko-tijelo','Ikosaedar',array['ikosaedar'],107);
select add_answer('geometrija','geometrijsko-tijelo','Elipsoid',array['elipsoid'],99);
select add_answer('geometrija','geometrijsko-tijelo','Zarubljeni stožac',array['zarubljeni stozac'],93);
select add_answer('geometrija','geometrijsko-tijelo','Polukugla',array['polukugla'],87);
select add_category('geometrija','matematicar','Matematičar');
select add_answer('geometrija','matematicar','Pitagora',array['pitagora'],1000);
select add_answer('geometrija','matematicar','Euklid',array['euklid'],536);
select add_answer('geometrija','matematicar','Arhimed',array['arhimed'],372);
select add_answer('geometrija','matematicar','Albert Einstein',array['einstein','albert einstein'],287);
select add_answer('geometrija','matematicar','Newton',array['newton'],235);
select add_answer('geometrija','matematicar','Gauss',array['gauss'],199);
select add_answer('geometrija','matematicar','Euler',array['euler'],174);
select add_answer('geometrija','matematicar','Descartes',array['descartes'],154);
select add_answer('geometrija','matematicar','Fibonacci',array['fibonacci'],138);
select add_answer('geometrija','matematicar','Pascal',array['pascal'],126);
select add_answer('geometrija','matematicar','Fermat',array['fermat'],116);
select add_answer('geometrija','matematicar','Leibniz',array['leibniz'],107);
select add_answer('geometrija','matematicar','Thales',array['thales','tales'],99);
select add_answer('geometrija','matematicar','Riemann',array['riemann'],93);
select add_answer('geometrija','matematicar','Hilbert',array['hilbert'],87);
select add_answer('geometrija','matematicar','Rudjer Bošković',array['boskovic','rudjer bosković'],82);
select add_answer('geometrija','matematicar','Hipatija',array['hipatija'],78);
select add_answer('geometrija','matematicar','Noether',array['noether'],74);
select add_answer('geometrija','matematicar','Ramanujan',array['ramanujan'],71);
select add_answer('geometrija','matematicar','Kovalevskaja',array['kovalevskaja'],67);
select add_category('geometrija','pojam-iz-geometrije','Pojam iz geometrije');
select add_answer('geometrija','pojam-iz-geometrije','Kut',array['kut'],1000);
select add_answer('geometrija','pojam-iz-geometrije','Pravac',array['pravac'],536);
select add_answer('geometrija','pojam-iz-geometrije','Točka',array['tocka'],372);
select add_answer('geometrija','pojam-iz-geometrije','Dužina',array['duzina'],287);
select add_answer('geometrija','pojam-iz-geometrije','Površina',array['povrsina'],235);
select add_answer('geometrija','pojam-iz-geometrije','Opseg',array['opseg'],199);
select add_answer('geometrija','pojam-iz-geometrije','Volumen',array['volumen'],174);
select add_answer('geometrija','pojam-iz-geometrije','Polumjer',array['radijus','polumjer'],154);
select add_answer('geometrija','pojam-iz-geometrije','Promjer',array['promjer'],138);
select add_answer('geometrija','pojam-iz-geometrije','Visina',array['visina'],126);
select add_answer('geometrija','pojam-iz-geometrije','Tangenta',array['tangenta'],116);
select add_answer('geometrija','pojam-iz-geometrije','Tetiva',array['tetiva'],107);
select add_answer('geometrija','pojam-iz-geometrije','Simetrala',array['simetrala'],99);
select add_answer('geometrija','pojam-iz-geometrije','Dijagonala',array['dijagonala'],93);
select add_answer('geometrija','pojam-iz-geometrije','Stranica',array['stranica'],87);
select add_answer('geometrija','pojam-iz-geometrije','Vrh',array['vrh'],82);
select add_answer('geometrija','pojam-iz-geometrije','Luk',array['luk'],78);
select add_answer('geometrija','pojam-iz-geometrije','Sjecište',array['sjeciste'],74);
select add_answer('geometrija','pojam-iz-geometrije','Paralela',array['paralela'],71);
select add_answer('geometrija','pojam-iz-geometrije','Okomica',array['okomica'],67);
select add_answer('geometrija','pojam-iz-geometrije','Os simetrije',array['os simetrije'],65);
select add_category('geometrija','vrsta-kuta-ili-trokuta','Vrsta kuta ili trokuta');
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Pravi kut',array['pravi kut'],1000);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Pravokutni',array['pravokutni'],536);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Jednakostraničan',array['jednakostranicni'],372);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Jednakokracni',array['jednakokracni'],287);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Šiljasti',array['siljasti'],235);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Tupi',array['tupi'],199);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Raznostraničan',array['raznostranicni'],174);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Ispruženi',array['ispruzeni'],154);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Puni',array['puni'],138);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Sukuti',array['sukuti'],126);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Vrsni',array['vrsni'],116);
select add_answer('geometrija','vrsta-kuta-ili-trokuta','Iskrenuti',array['iskrenuti'],107);
select add_category('geometrija','predmet-okruglog-oblika','Predmet okruglog oblika');
select add_answer('geometrija','predmet-okruglog-oblika','Lopta',array['lopta'],1000);
select add_answer('geometrija','predmet-okruglog-oblika','Sat',array['sat'],536);
select add_answer('geometrija','predmet-okruglog-oblika','Kotač',array['kotac'],372);
select add_answer('geometrija','predmet-okruglog-oblika','Pizza',array['pizza'],287);
select add_answer('geometrija','predmet-okruglog-oblika','Novčić',array['novcic'],235);
select add_answer('geometrija','predmet-okruglog-oblika','Tanjur',array['tanjur'],199);
select add_answer('geometrija','predmet-okruglog-oblika','CD',array['cd'],174);
select add_answer('geometrija','predmet-okruglog-oblika','Pločica',array['plocica'],154);
select add_answer('geometrija','predmet-okruglog-oblika','Prsten',array['prsten'],138);
select add_answer('geometrija','predmet-okruglog-oblika','Gumb',array['gumb'],126);
select add_answer('geometrija','predmet-okruglog-oblika','Sunce',array['sunce'],116);
select add_answer('geometrija','predmet-okruglog-oblika','Mjesec',array['mjesec'],107);
select add_answer('geometrija','predmet-okruglog-oblika','Kolut',array['kolut'],99);
select add_answer('geometrija','predmet-okruglog-oblika','Volan',array['volan'],93);
select add_answer('geometrija','predmet-okruglog-oblika','Poklopac',array['poklopac'],87);
select add_answer('geometrija','predmet-okruglog-oblika','Dugme',array['dugme'],82);
select add_answer('geometrija','predmet-okruglog-oblika','Frizbi',array['frizbi'],78);
select add_answer('geometrija','predmet-okruglog-oblika','Palačinka',array['palacinka'],74);
select add_answer('geometrija','predmet-okruglog-oblika','Torta',array['torta'],71);
select add_answer('geometrija','predmet-okruglog-oblika','Bubanj',array['bubanj'],67);
select add_answer('geometrija','predmet-okruglog-oblika','Lampion',array['lampion'],65);
select add_category('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Predmet pravokutnog ili kvadratnog oblika');
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Ekran',array['ekran'],1000);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Prozor',array['prozor'],536);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Vrata',array['vrata'],372);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Stol',array['stol'],287);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Knjiga',array['knjiga'],235);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Mobitel',array['mobitel'],199);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Televizor',array['televizor'],174);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Šahovnica',array['sahovnica'],154);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Ploča',array['ploca'],138);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Papir',array['papir'],126);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Kutija',array['kutija'],116);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Ormar',array['ormar'],107);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Kreveta',array['kreveta','krevet'],99);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Tepih',array['tepih'],93);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Zastava',array['zastava'],87);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Maramica',array['maramica'],82);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Sapun',array['sapun'],78);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Cigla',array['cigla'],74);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Tablet',array['tablet'],71);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Opeka',array['opeka'],67);
select add_answer('geometrija','predmet-pravokutnog-ili-kvadratnog-oblika','Ploča cokolade',array['ploca cokolade','cokolada'],65);
select add_category('geometrija','mjerna-jedinica','Mjerna jedinica');
select add_answer('geometrija','mjerna-jedinica','Metar',array['metar'],1000);
select add_answer('geometrija','mjerna-jedinica','Centimetar',array['centimetar'],536);
select add_answer('geometrija','mjerna-jedinica','Kilometar',array['kilometar'],372);
select add_answer('geometrija','mjerna-jedinica','Litra',array['litra'],287);
select add_answer('geometrija','mjerna-jedinica','Milimetar',array['milimetar'],235);
select add_answer('geometrija','mjerna-jedinica','Kilogram',array['kilogram'],199);
select add_answer('geometrija','mjerna-jedinica','Stupanj',array['stupanj'],174);
select add_answer('geometrija','mjerna-jedinica','Sekunda',array['sekunda'],154);
select add_answer('geometrija','mjerna-jedinica','Kvadratni metar',array['kvadratni metar'],138);
select add_answer('geometrija','mjerna-jedinica','Kubni metar',array['kubni metar'],126);
select add_answer('geometrija','mjerna-jedinica','Hektar',array['hektar'],116);
select add_answer('geometrija','mjerna-jedinica','Milja',array['milja'],107);
select add_answer('geometrija','mjerna-jedinica','Inch',array['inc','inch'],99);
select add_answer('geometrija','mjerna-jedinica','Stopa',array['stopa'],93);
select add_answer('geometrija','mjerna-jedinica','Radijan',array['radijan'],87);
select add_answer('geometrija','mjerna-jedinica','Arc',array['arc','ar'],82);
select add_answer('geometrija','mjerna-jedinica','Dekametar',array['dekametar'],78);
select add_answer('geometrija','mjerna-jedinica','Nautička milja',array['nautička milja','nauticka milja'],74);

-- ===== 005_submit_guard.sql =====
-- 005_submit_guard.sql — zaštita od dvostrukog slanja: odgovor vrijedi samo za pitanje koje klijent vidi
create or replace function submit_answer_at(p_play uuid, p_raw text, p_expected_pos int)
returns table(o_pos smallint, o_status text, o_km int, o_answer text, o_total_km int, o_finished boolean, o_transport text)
language plpgsql as $$
declare cur smallint;
begin
  select current_pos into cur from plays where id = p_play for update;
  if cur is null then raise exception 'partija ne postoji'; end if;
  if cur <> p_expected_pos then raise exception 'pogrešno pitanje' using errcode = 'P0002'; end if;
  return query select s.o_pos, s.o_status, s.o_km, s.o_answer, s.o_total_km, s.o_finished, transport_for_km(s.o_km)
                 from submit_answer(p_play, p_raw) s;
end $$;

-- ===== 006_pending_km.sql =====
-- 006_pending_km.sql — nepoznat odgovor ne smije vrijediti više od čestog točnog (inače se isplati upisivati nasumično).
-- Privremeno dobiva malo koraka; kad ga moderator odobri, approve_answer() preračuna na pravu rijetkost, a reject_answer() na 0.
update editions set pending_km = 25;
alter table editions alter column pending_km set default 25;


-- ===== 007_sessions.sql =====
create table if not exists sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists sessions_user_idx on sessions (user_id);
create index if not exists sessions_exp_idx on sessions (expires_at);
-- 008_sync.sql — sinkronizacija kuriranih popisa odgovora (web/data/<edicija>.json) u bazu.
-- Idempotentno: može se pokretati više puta. Ne briše ništa; stvarni pogoci (hits) ostaju.
create or replace function sync_edition(p_data jsonb) returns jsonb
language plpgsql as $$
declare
  ed_id int; ed_slug text := p_data->>'edition';
  cat jsonb; ans jsonb; cid int;
  aid bigint; cand bigint; al text; nrm text;
  used bigint[]; n_new int := 0; n_upd int := 0; n_skip int := 0; n_approved int := 0; n_cat int := 0;
  stale jsonb;
begin
  select id into ed_id from editions where slug = ed_slug;
  if ed_id is null then raise exception 'nepoznata edicija %', ed_slug; end if;

  for cat in select * from jsonb_array_elements(p_data->'categories') loop
    n_cat := n_cat + 1;
    insert into categories(edition_id, slug, name) values (ed_id, cat->>'slug', cat->>'name')
      on conflict (edition_id, slug) do update set name = excluded.name
      returning id into cid;
    used := '{}';

    for ans in select * from jsonb_array_elements(cat->'answers') loop
      nrm := norm_text(ans->>'display');
      aid := null;
      -- 1) postojeći odgovor: po kanonskom imenu, zatim po aliasima (ne onaj koji je već dodijeljen ovom sinkom)
      for al in select nrm union all select jsonb_array_elements_text(ans->'aliases') loop
        select answer_id into cand from answer_aliases where category_id = cid and alias_norm = norm_text(al);
        if cand is not null and not (cand = any(used)) then aid := cand; exit; end if;
      end loop;

      if aid is null then
        insert into answers(category_id, display, norm, prior_weight, status)
          values (cid, ans->>'display', nrm, (ans->>'weight')::int, 'approved')
          on conflict (category_id, norm) do update set display = excluded.display, prior_weight = excluded.prior_weight
          returning id into aid;
        n_new := n_new + 1;
      else
        update answers set display = ans->>'display', norm = nrm, prior_weight = (ans->>'weight')::int,
               status = case when status <> 'approved' then 'approved' else status end
         where id = aid and (display, norm, prior_weight, status) is distinct from
               (ans->>'display', nrm, (ans->>'weight')::int, 'approved');
        if found then n_upd := n_upd + 1; end if;
        update play_answers set status = 'matched', km = km_for_share(answer_share(aid))
         where answer_id = aid and status in ('pending', 'rejected');
        if found then n_approved := n_approved + 1; end if;
      end if;
      used := used || aid;

      for al in select nrm union all select jsonb_array_elements_text(ans->'aliases') loop
        insert into answer_aliases(category_id, alias_norm, answer_id) values (cid, norm_text(al), aid)
          on conflict (category_id, alias_norm) do nothing;
        if not found then
          if (select answer_id from answer_aliases where category_id = cid and alias_norm = norm_text(al)) <> aid then
            n_skip := n_skip + 1;
          end if;
        end if;
      end loop;
    end loop;
  end loop;

  perform recompute_totals();

  -- stari odgovori koji nisu na kuriranom popisu (npr. dupli ili rijetki unosi igrača)
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'category', c.slug, 'display', a.display, 'hits', a.hits, 'status', a.status)), '[]')
    into stale
    from answers a join categories c on c.id = a.category_id
   where c.edition_id = ed_id and a.status = 'approved' and a.prior_weight > 0
     and not exists (select 1 from jsonb_array_elements(p_data->'categories') k, jsonb_array_elements(k->'answers') x
                      where k->>'slug' = c.slug and norm_text(x->>'display') = a.norm);

  return jsonb_build_object('categories', n_cat, 'new', n_new, 'updated', n_upd, 'revived', n_approved,
                            'aliasConflicts', n_skip, 'notOnList', stale);
end $$;
-- Igra "Pogodi karijeru": tablica igrača s klubovima po redu + dnevne partije.

create table if not exists players (
  id         serial primary key,
  name       text   not null,
  norm       text   not null unique,
  aliases    text[] not null default '{}',   -- normalizirani alternativni nazivi (prezime, nadimak)
  country    text   not null,
  position   text   not null,
  born       int    not null,
  clubs      text[] not null,                -- seniorski klubovi po redu
  active     boolean not null default true
);
create index if not exists players_norm_idx on players (norm text_pattern_ops);

create table if not exists career_plays (
  user_id    uuid not null references users(id) on delete cascade,
  play_date  date not null,
  player_id  int  not null references players(id),
  guesses    int[] not null default '{}',    -- id-evi pogođenih igrača po redu
  finished   boolean not null default false,
  won        boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, play_date)
);
create index if not exists career_plays_date_idx on career_plays (play_date, won);

-- Idempotentni upsert popisa igrača iz repozitorija (web/data/players.json).
-- p_data: [{name, aliases:[..], country, position, born, clubs:[..]}]
create or replace function sync_players(p_data jsonb) returns jsonb
language plpgsql as $$
declare
  x jsonb; n_new int := 0; n_upd int := 0; ex int;
begin
  for x in select * from jsonb_array_elements(p_data) loop
    select id into ex from players where norm = norm_text(x->>'name');
    if ex is null then
      insert into players(name, norm, aliases, country, position, born, clubs)
      values (x->>'name', norm_text(x->>'name'),
              coalesce((select array_agg(distinct norm_text(a)) from jsonb_array_elements_text(x->'aliases') a), '{}'),
              x->>'country', x->>'position', (x->>'born')::int,
              (select array_agg(c) from jsonb_array_elements_text(x->'clubs') c));
      n_new := n_new + 1;
    else
      update players set name = x->>'name',
             aliases = coalesce((select array_agg(distinct norm_text(a)) from jsonb_array_elements_text(x->'aliases') a), '{}'),
             country = x->>'country', position = x->>'position', born = (x->>'born')::int,
             clubs = (select array_agg(c) from jsonb_array_elements_text(x->'clubs') c)
       where id = ex;
      n_upd := n_upd + 1;
    end if;
  end loop;
  return jsonb_build_object('new', n_new, 'updated', n_upd, 'total', (select count(*) from players));
end $$;

-- Igrač dana: determinističan izbor po datumu (ne ponavlja se dok ne prođu svi, grubo: poredak po md5).
create or replace function career_player_of(p_date date) returns int
language sql stable as $$
  select id from players where active order by md5(id::text || p_date::text) limit 1
$$;
-- Igra "Pogodi igrača": dnevni igrač s tragovima koji se otkrivaju uz svaki promašaj.
create table if not exists clue_plays (
  user_id    uuid not null references users(id) on delete cascade,
  play_date  date not null,
  player_id  int  not null references players(id),
  guesses    int[] not null default '{}',
  finished   boolean not null default false,
  won        boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, play_date)
);
create index if not exists clue_plays_date_idx on clue_plays (play_date, won);

-- Drugačiji poredak nego u "Pogodi karijeru" i nikad isti igrač istog dana.
create or replace function clue_player_of(p_date date) returns int
language sql stable as $$
  select id from players
   where active and id <> (select career_player_of(p_date))
   order by md5('g' || id::text || p_date::text) limit 1
$$;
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
-- Vrijeme završetka partije (za poredak pri jednakom rezultatu) u svim novim igrama.
alter table career_plays add column if not exists finished_at timestamptz;
alter table clue_plays   add column if not exists finished_at timestamptz;
alter table bingo_plays  add column if not exists finished_at timestamptz;
alter table users add column if not exists avatar text;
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
-- Spremljene bingo mreže (po seedu: datum ili slucajna oznaka probne runde) - brzi start bez ucitavanja svih igraca.
create table if not exists bingo_grids (
  seed text primary key,
  grid jsonb not null,
  created_at timestamptz not null default now()
);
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
-- 018_suggest.sql — približan upis se više ne prihvaća tiho: igrač dobiva prijedlog i potvrđuje ("Jesi li mislio na ...?")
create or replace function match_answer(p_cat int, p_norm text) returns bigint
language sql stable as $$
  select answer_id from answer_aliases where category_id = p_cat and alias_norm = p_norm
$$;

-- Najbliži odobreni odgovor za trenutno pitanje; prazno ako je upis točan, prekratak, kasno ili nema sličnog
create or replace function suggest_for(p_play uuid, p_raw text) returns table(answer_id bigint, display text)
language plpgsql stable as $$
declare pl plays%rowtype; ed editions%rowtype; cat int; n text; elapsed numeric; d int;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is not null then return; end if;
  select * into ed from editions where id = pl.edition_id;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = pl.current_pos;
  elapsed := extract(epoch from (now() - pl.question_started_at));
  if elapsed > ed.seconds_per_q then return; end if;
  n := left(norm_text(p_raw), 60);
  if length(n) < 3 then return; end if;
  if exists (select 1 from answer_aliases where category_id = cat and alias_norm = n) then return; end if;
  d := case when length(n) > 10 then 3 when length(n) > 6 then 2 when length(n) > 3 then 1 else 0 end;
  return query
    select a.id, a.display
      from answer_aliases al join answers a on a.id = al.answer_id
     where al.category_id = cat and a.status = 'approved'
       and ((d > 0 and abs(length(al.alias_norm) - length(n)) <= d and levenshtein(al.alias_norm, n) <= d)
         or (length(n) >= 4 and left(al.alias_norm, length(n)) = n)
         or (length(n) >= 5 and al.alias_norm like '% ' || n || '%'))
     order by levenshtein(left(al.alias_norm, 60), n), (a.prior_weight + a.hits) desc
     limit 1;
end $$;

-- Prikazno ime odgovora, ali samo ako pripada kategoriji trenutnog pitanja
create or replace function answer_display_for(p_play uuid, p_answer bigint) returns text
language sql stable as $$
  select a.display from plays pl
    join daily_game_categories dc on dc.edition_id = pl.edition_id and dc.game_date = pl.game_date and dc.pos = pl.current_pos
    join answers a on a.category_id = dc.category_id and a.id = p_answer and a.status = 'approved'
   where pl.id = p_play
$$;
-- Alias koji pokazuje na krivi odgovor, a postoji odgovor s tim kanonskim imenom (blokira sinkronizaciju)
delete from answer_aliases al
 using answers a
 where al.answer_id = a.id and a.norm <> al.alias_norm
   and exists (select 1 from answers b where b.category_id = al.category_id and b.norm = al.alias_norm);
insert into answer_aliases(category_id, alias_norm, answer_id)
  select category_id, norm, id from answers on conflict do nothing;
-- 020_speed.sql — brzi odgovor (prvih 7 s) x1.1, spori (zadnjih 7 s) x0.9
alter table play_answers add column if not exists mult numeric not null default 1;
drop function if exists submit_answer_at(uuid, text, int);
drop function if exists submit_answer(uuid, text);
create or replace function submit_answer(p_play uuid, p_raw text)
returns table(o_pos smallint, o_status text, o_km int, o_answer text, o_total_km int, o_finished boolean, o_base int, o_mult numeric)
language plpgsql as $$
declare
  pl plays%rowtype; ed editions%rowtype; a answers%rowtype;
  cat int; n text; base int := 0; mult numeric := 1; aid bigint; k int := 0; st text; elapsed numeric; nq int; fin boolean := false;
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
      if a.status = 'approved' then st := 'matched'; base := km_for_share(answer_share(aid)); k := base;
        if elapsed < 7 then mult := 1.1; elsif elapsed >= ed.seconds_per_q - 7 then mult := 0.9; end if;
        k := round(base * mult)::int;
      elsif a.status = 'pending' then st := 'pending'; k := ed.pending_km; base := k;
      else st := 'rejected'; k := 0; end if;
      update answers set hits = hits + 1 where id = aid;   -- poslije bodovanja, da odgovor ne pomaže sam sebi
    end if;
  end if;

  insert into play_answers(play_id, pos, category_id, raw_input, norm_input, answer_id, status, km, mult)
    values (pl.id, pl.current_pos, cat, left(p_raw, 200), n, aid, st, k, mult);

  fin := pl.current_pos >= nq;
  update plays set total_km = total_km + k,
         current_pos = case when fin then current_pos else current_pos + 1 end,
         question_started_at = now(),
         finished_at = case when fin then now() end
   where id = pl.id;

  return query select pl.current_pos, st, k, a.display, pl.total_km + k, fin, base, mult;
end $$;

create or replace function submit_answer_at(p_play uuid, p_raw text, p_expected_pos int)
returns table(o_pos smallint, o_status text, o_km int, o_answer text, o_total_km int, o_finished boolean, o_transport text, o_mult numeric)
language plpgsql as $$
declare cur smallint;
begin
  select current_pos into cur from plays where id = p_play for update;
  if cur is null then raise exception 'partija ne postoji'; end if;
  if cur <> p_expected_pos then raise exception 'pogrešno pitanje' using errcode = 'P0002'; end if;
  return query select s.o_pos, s.o_status, s.o_km, s.o_answer, s.o_total_km, s.o_finished, transport_for_km(s.o_base), s.o_mult
                 from submit_answer(p_play, p_raw) s;
end $$;

create or replace function approve_answer(p_answer bigint, p_merge_into bigint default null) returns void
language plpgsql as $$
begin
  if p_merge_into is not null then
    update answer_aliases set answer_id = p_merge_into where answer_id = p_answer;
    update play_answers set answer_id = p_merge_into, status = 'matched' where answer_id = p_answer;
    update answers set hits = hits + (select hits from answers where id = p_answer) where id = p_merge_into;
    delete from answers where id = p_answer;
    update play_answers set km = round(km_for_share(answer_share(p_merge_into)) * mult)::int
     where answer_id = p_merge_into and status = 'matched';
  else
    update answers set status = 'approved', prior_weight = greatest(prior_weight, 1) where id = p_answer;
    update play_answers set status = 'matched', km = round(km_for_share(answer_share(p_answer)) * mult)::int
     where answer_id = p_answer and status = 'pending';
  end if;
  perform recompute_totals();
end $$;

-- 021_custom.sql
alter table categories add column if not exists custom boolean not null default false;
create table if not exists scheduled_categories (
  edition_id  int  not null references editions(id) on delete cascade,
  game_date   date not null,
  category_id int  not null references categories(id) on delete cascade,
  primary key (edition_id, game_date, category_id)
);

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
    select ed.id, p_date, row_number() over (order by md5(p_date::text || s.id::text))::smallint, s.id
      from (
        select id from (
          select c.id, 0 as pri from categories c
            join scheduled_categories sc on sc.category_id = c.id and sc.edition_id = ed.id and sc.game_date = p_date
           where c.edition_id = ed.id and c.active
          union all
          select c.id, 1 from categories c
           where c.edition_id = ed.id and c.active
             and not exists (select 1 from scheduled_categories sc
                              where sc.category_id = c.id and sc.edition_id = ed.id and sc.game_date = p_date)
        ) u
        order by pri, md5(p_date::text || id::text)
        limit ed.questions_per_day
      ) s;
  end if;
end $$;

-- 022_unlisted.sql — odgovor koji nije na popisu: 0 bodova ('unlisted'); igrač ga može prijaviti na provjeru
alter table play_answers drop constraint if exists play_answers_status_check;
alter table play_answers add constraint play_answers_status_check
  check (status in ('matched','pending','rejected','empty','late','unlisted'));

create or replace function submit_answer(p_play uuid, p_raw text)
returns table(o_pos smallint, o_status text, o_km int, o_answer text, o_total_km int, o_finished boolean, o_base int, o_mult numeric)
language plpgsql as $$
declare
  pl plays%rowtype; ed editions%rowtype; a answers%rowtype;
  cat int; n text; base int := 0; mult numeric := 1; aid bigint; k int := 0; st text; elapsed numeric; nq int; fin boolean := false;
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
  elsif elapsed > ed.seconds_per_q + 3 then st := 'late';
  else
    aid := match_answer(cat, n);
    if aid is null then
      if length(n) >= 2 then st := 'unlisted'; else st := 'empty'; end if;
    else
      select * into a from answers where id = aid;
      if a.status = 'approved' then
        st := 'matched'; base := km_for_share(answer_share(aid));
        if elapsed < 7 then mult := 1.1; elsif elapsed >= ed.seconds_per_q - 7 then mult := 0.9; end if;
        k := round(base * mult)::int;
        update answers set hits = hits + 1 where id = aid;
      elsif a.status = 'pending' then st := 'unlisted';     -- tuđa prijava još čeka; 0 bodova dok se ne odobri
      else st := 'rejected'; end if;
    end if;
  end if;

  insert into play_answers(play_id, pos, category_id, raw_input, norm_input, answer_id, status, km, mult)
    values (pl.id, pl.current_pos, cat, left(p_raw, 200), n, aid, st, k, mult);

  fin := pl.current_pos >= nq;
  update plays set total_km = total_km + k,
         current_pos = case when fin then current_pos else current_pos + 1 end,
         question_started_at = now(),
         finished_at = case when fin then now() end
   where id = pl.id;

  return query select pl.current_pos, st, k, a.display, pl.total_km + k, fin, base, mult;
end $$;

-- Igrač prijavljuje svoj neprepoznati odgovor na provjeru: tek tada ulazi u red za odobravanje.
create or replace function report_answer(p_play uuid, p_pos int) returns text
language plpgsql as $$
declare pa play_answers%rowtype; aid bigint; ap answers%rowtype;
begin
  select * into pa from play_answers where play_id = p_play and pos = p_pos for update;
  if not found or pa.status <> 'unlisted' then return 'none'; end if;
  aid := pa.answer_id;
  if aid is null then
    insert into answers(category_id, display, norm, status)
      values (pa.category_id, left(btrim(pa.raw_input), 60), pa.norm_input, 'pending')
      on conflict (category_id, norm) do nothing returning id into aid;
    if aid is null then select id into aid from answers where category_id = pa.category_id and norm = pa.norm_input; end if;
    insert into answer_aliases values (pa.category_id, pa.norm_input, aid) on conflict do nothing;
  end if;
  select * into ap from answers where id = aid;
  if ap.status = 'approved' then
    update play_answers set answer_id = aid, status = 'matched', km = km_for_share(answer_share(aid)) where play_id = p_play and pos = p_pos;
    perform recompute_totals();
    return 'approved';
  elsif ap.status = 'rejected' then
    update play_answers set answer_id = aid, status = 'rejected', km = 0 where play_id = p_play and pos = p_pos;
    return 'rejected';
  end if;
  update play_answers set answer_id = aid, status = 'pending', km = 0 where play_id = p_play and pos = p_pos;
  update answers set hits = hits + 1 where id = aid;
  return 'pending';
end $$;

-- 023_tier.sql — admin bira razinu bodova pri odobravanju; Claudeov prijedlog uz pristigli odgovor
alter table answers add column if not exists suggested_km int;
alter table answers add column if not exists suggested_note text;

create or replace function set_answer_tier(p_answer bigint, p_km int) returns void
language plpgsql as $$
declare s numeric; t numeric; w int; h bigint; cat int;
begin
  s := case p_km when 20 then 0.25 when 40 then 0.14 when 80 then 0.07 when 120 then 0.035
                 when 160 then 0.016 when 200 then 0.0072 when 300 then 0.003 else null end;
  if s is null then raise exception 'neispravna razina bodova'; end if;
  select category_id, hits into cat, h from answers where id = p_answer;
  select coalesce(sum(prior_weight + hits), 0) into t from answers where category_id = cat and status = 'approved' and id <> p_answer;
  w := greatest(1, round(s * t / (1 - s) - h)::int);
  update answers set prior_weight = w where id = p_answer;
end $$;

-- 024_daily_only.sql — nema više dodatnih (probnih) rundi: current_play vraća samo dnevnu partiju
create or replace function current_play(p_user uuid, p_edition text) returns plays
language plpgsql as $$
declare ed editions%rowtype; pl plays%rowtype;
begin
  select * into ed from editions where slug = p_edition;
  if not found then raise exception 'nepoznata edicija %', p_edition; end if;
  select * into pl from plays where user_id = p_user and edition_id = ed.id and game_date = today_hr();
  return pl;
end $$;
-- Dnevni kvizovi činjeničnog znanja po ligama (višestruki izbor): Premier liga, HNL, Bundesliga, La Liga, Serie A, Liga prvaka.
create table if not exists quiz_questions (
  id          serial primary key,
  league      text not null check (league in ('pl','hnl','bl','la','sa','cl')),
  question    text not null,
  options     text[] not null check (cardinality(options) = 4),
  correct     smallint not null check (correct between 0 and 3),
  explanation text,
  play_date   date,                         -- null = u zajedničkom fondu, inače zakazano za taj dan
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists quiz_questions_idx on quiz_questions (league, play_date) where active;

create table if not exists quiz_plays (
  user_id             uuid not null references users(id) on delete cascade,
  league              text not null check (league in ('pl','hnl','bl','la','sa','cl')),
  play_date           date not null,
  round               int not null default 0,
  qids                int[] not null,
  answers             smallint[] not null default '{}',   -- odabrani odgovor po pitanju, -1 = isteklo vrijeme
  total_ms            int not null default 0,
  question_started_at timestamptz not null default now(),
  finished            boolean not null default false,
  finished_at         timestamptz,
  created_at          timestamptz not null default now(),
  primary key (user_id, league, play_date)
);
create index if not exists quiz_plays_date_idx on quiz_plays (play_date, league);
-- Neprepoznat odgovor ne troši pitanje dok ima vremena: provjera bez upisa i prijava teksta na provjeru.
create or replace function probe_answer(p_play uuid, p_raw text) returns text
language plpgsql as $$
declare pl plays%rowtype; ed editions%rowtype; cat int; n text; aid bigint; elapsed numeric;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is not null then return 'none'; end if;
  select * into ed from editions where id = pl.edition_id;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = pl.current_pos;
  n := left(norm_text(p_raw), 60);
  if n = '' then return 'empty'; end if;
  elapsed := extract(epoch from (now() - pl.question_started_at));
  if elapsed > ed.seconds_per_q then return 'late'; end if;
  aid := match_answer(cat, n);
  if aid is not null and (select status from answers where id = aid) = 'approved' then return 'matched'; end if;
  return 'retry';
end $$;

create or replace function report_text(p_play uuid, p_raw text) returns text
language plpgsql as $$
declare pl plays%rowtype; cat int; n text; aid bigint; st text;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is not null then return 'none'; end if;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = pl.current_pos;
  n := left(norm_text(p_raw), 60);
  if length(n) < 2 then return 'none'; end if;
  aid := match_answer(cat, n);
  if aid is null then
    insert into answers(category_id, display, norm, status)
      values (cat, left(btrim(p_raw), 60), n, 'pending')
      on conflict (category_id, norm) do nothing returning id into aid;
    if aid is null then select id into aid from answers where category_id = cat and norm = n; end if;
    insert into answer_aliases values (cat, n, aid) on conflict do nothing;
  end if;
  select status into st from answers where id = aid;
  if st = 'pending' then update answers set hits = hits + 1 where id = aid; end if;
  return coalesce(st, 'none');
end $$;
-- Prijave odgovora na provjeru: igrač vidi status i objašnjenje, a pri ulasku dobiva obavijest o odluci.
create table if not exists answer_reports (
  id          bigserial primary key,
  user_id     uuid not null references users(id) on delete cascade,
  category_id int not null,
  answer_id   bigint,
  text        text not null,
  norm        text not null,
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  reason      text,
  merged_to   text,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  seen_at     timestamptz,
  unique (user_id, category_id, norm)
);
create index if not exists answer_reports_user_idx on answer_reports (user_id, created_at desc);
create index if not exists answer_reports_answer_idx on answer_reports (answer_id) where status = 'pending';

create or replace function add_report(p_user uuid, p_cat int, p_aid bigint, p_raw text, p_norm text, p_st text) returns void
language sql as $$
  insert into answer_reports(user_id, category_id, answer_id, text, norm, status, decided_at, seen_at)
  values (p_user, p_cat, p_aid, left(btrim(p_raw), 60), p_norm,
          case when p_st in ('approved','rejected') then p_st else 'pending' end,
          case when p_st in ('approved','rejected') then now() end,
          case when p_st in ('approved','rejected') then now() end)
  on conflict (user_id, category_id, norm) do nothing;
$$;

-- Odluka administratora: svi koji čekaju na taj odgovor dobivaju ishod (i objašnjenje) i novu obavijest.
create or replace function decide_reports(p_answer bigint, p_status text, p_reason text, p_merged_to text) returns void
language sql as $$
  update answer_reports set status = p_status, reason = nullif(btrim(coalesce(p_reason, '')), ''), merged_to = p_merged_to,
         decided_at = now(), seen_at = null
   where answer_id = p_answer and status = 'pending';
$$;

create or replace function report_answer(p_play uuid, p_pos int) returns text
language plpgsql as $$
declare pa play_answers%rowtype; aid bigint; ap answers%rowtype; uid uuid;
begin
  select * into pa from play_answers where play_id = p_play and pos = p_pos for update;
  if not found or pa.status <> 'unlisted' then return 'none'; end if;
  select user_id into uid from plays where id = p_play;
  aid := pa.answer_id;
  if aid is null then
    insert into answers(category_id, display, norm, status)
      values (pa.category_id, left(btrim(pa.raw_input), 60), pa.norm_input, 'pending')
      on conflict (category_id, norm) do nothing returning id into aid;
    if aid is null then select id into aid from answers where category_id = pa.category_id and norm = pa.norm_input; end if;
    insert into answer_aliases values (pa.category_id, pa.norm_input, aid) on conflict do nothing;
  end if;
  select * into ap from answers where id = aid;
  if ap.status = 'approved' then
    update play_answers set answer_id = aid, status = 'matched', km = km_for_share(answer_share(aid)) where play_id = p_play and pos = p_pos;
    perform recompute_totals();
    perform add_report(uid, pa.category_id, aid, pa.raw_input, pa.norm_input, 'approved');
    return 'approved';
  elsif ap.status = 'rejected' then
    update play_answers set answer_id = aid, status = 'rejected', km = 0 where play_id = p_play and pos = p_pos;
    perform add_report(uid, pa.category_id, aid, pa.raw_input, pa.norm_input, 'rejected');
    return 'rejected';
  end if;
  update play_answers set answer_id = aid, status = 'pending', km = 0 where play_id = p_play and pos = p_pos;
  update answers set hits = hits + 1 where id = aid;
  perform add_report(uid, pa.category_id, aid, pa.raw_input, pa.norm_input, 'pending');
  return 'pending';
end $$;

create or replace function report_text(p_play uuid, p_raw text) returns text
language plpgsql as $$
declare pl plays%rowtype; cat int; n text; aid bigint; st text;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is not null then return 'none'; end if;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = pl.current_pos;
  n := left(norm_text(p_raw), 60);
  if length(n) < 2 then return 'none'; end if;
  aid := match_answer(cat, n);
  if aid is null then
    insert into answers(category_id, display, norm, status)
      values (cat, left(btrim(p_raw), 60), n, 'pending')
      on conflict (category_id, norm) do nothing returning id into aid;
    if aid is null then select id into aid from answers where category_id = cat and norm = n; end if;
    insert into answer_aliases values (cat, n, aid) on conflict do nothing;
  end if;
  select status into st from answers where id = aid;
  if st = 'pending' then update answers set hits = hits + 1 where id = aid; end if;
  perform add_report(pl.user_id, cat, aid, p_raw, n, coalesce(st, 'pending'));
  return coalesce(st, 'none');
end $$;

-- Već postojeće prijave na čekanju (prije ove izmjene)
insert into answer_reports(user_id, category_id, answer_id, text, norm, status)
  select p.user_id, pa.category_id, pa.answer_id, left(btrim(pa.raw_input), 60), pa.norm_input, 'pending'
    from play_answers pa join plays p on p.id = pa.play_id
    join answers a on a.id = pa.answer_id and a.status = 'pending'
   where pa.status = 'pending' and pa.answer_id is not null
  on conflict do nothing;
-- Admin bira igrača dana za "Pogodi karijeru" i "Pogodi igrača"; bez odabira ostaje determinističan nasumični izbor.
create table if not exists scheduled_players (
  game      text not null check (game in ('karijera','igrac')),
  game_date date not null,
  player_id int  not null references players(id),
  primary key (game, game_date)
);

create or replace function career_player_of(p_date date) returns int
language sql stable as $$
  select coalesce(
    (select player_id from scheduled_players where game = 'karijera' and game_date = p_date),
    (select id from players
      where active and id is distinct from (select player_id from scheduled_players where game = 'igrac' and game_date = p_date)
      order by md5(id::text || p_date::text) limit 1))
$$;

create or replace function clue_player_of(p_date date) returns int
language sql stable as $$
  select coalesce(
    (select player_id from scheduled_players where game = 'igrac' and game_date = p_date),
    (select id from players
      where active and id <> (select career_player_of(p_date))
      order by md5('g' || id::text || p_date::text) limit 1))
$$;
-- Oznake igrača za bingo (osvajač SP-a, Zlatna lopta, najbolji strijelac lige...)
alter table players add column if not exists tags text[] not null default '{}';
create index if not exists players_tags_gin on players using gin (tags);

-- p_data: {"oznaka": ["Ime", ...], ...}. Za svaku oznaku u p_data prvo se briše stara pa postavlja iznova.
create or replace function apply_tags(p_data jsonb) returns jsonb
language plpgsql as $$
declare k text; names jsonb; n int; res jsonb := '{}'::jsonb;
begin
  for k, names in select * from jsonb_each(p_data) loop
    update players set tags = array_remove(tags, k) where k = any(tags);
    update players p set tags = array_append(p.tags, k)
     where p.tags is not null and not (k = any(p.tags))
       and exists (select 1 from jsonb_array_elements_text(names) nm
                    where norm_text(nm) = p.norm or norm_text(nm) = any(p.aliases));
    select count(*) into n from players where k = any(tags);
    res := res || jsonb_build_object(k, n);
  end loop;
  return res;
end $$;
-- Box2Box: 3 minute, više igrača po polju, bod za svakog upisanog igrača
alter table bingo_plays add column if not exists entries jsonb not null default '{}';
alter table bingo_plays add column if not exists score int not null default 0;
alter table bingo_plays add column if not exists started_at timestamptz;
alter table bingo_plays add column if not exists last_at timestamptz;
update bingo_plays set score = cardinality(array_remove(cells, 0)), started_at = coalesce(started_at, created_at), last_at = coalesce(last_at, finished_at) where score = 0 and started_at is null;
-- 031_next_button.sql — nakon odgovora igrač mora stisnuti gumb za iduće pitanje; sat iduđeg pitanja kreće tek tada
alter table plays add column if not exists waiting boolean not null default false;
-- Neprepoznati pokušaji (igrač je mogao upisati drugi odgovor) čuvaju se da ih se može prijaviti nakon partije.
create table if not exists play_misses (
  play_id  uuid not null references plays(id) on delete cascade,
  pos      int  not null,
  raw      text not null,
  norm     text not null,
  reported boolean not null default false,
  primary key (play_id, pos, norm)
);

create or replace function note_miss(p_play uuid, p_raw text) returns void
language plpgsql as $$
declare pl plays%rowtype; n text;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is not null then return; end if;
  n := left(norm_text(p_raw), 60);
  if length(n) < 2 then return; end if;
  insert into play_misses(play_id, pos, raw, norm) values (p_play, pl.current_pos, left(btrim(p_raw), 60), n)
    on conflict do nothing;
end $$;

create or replace function report_miss(p_play uuid, p_pos int, p_norm text) returns text
language plpgsql as $$
declare pl plays%rowtype; m play_misses%rowtype; cat int; aid bigint; st text;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is null then return 'none'; end if;
  select * into m from play_misses where play_id = p_play and pos = p_pos and norm = p_norm;
  if not found then return 'none'; end if;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = p_pos;
  aid := match_answer(cat, m.norm);
  if aid is null then
    insert into answers(category_id, display, norm, status) values (cat, m.raw, m.norm, 'pending')
      on conflict (category_id, norm) do nothing returning id into aid;
    if aid is null then select id into aid from answers where category_id = cat and norm = m.norm; end if;
    insert into answer_aliases values (cat, m.norm, aid) on conflict do nothing;
  end if;
  select status into st from answers where id = aid;
  if st = 'pending' then update answers set hits = hits + 1 where id = aid; end if;
  perform add_report(pl.user_id, cat, aid, m.raw, m.norm, coalesce(st, 'pending'));
  update play_misses set reported = true where play_id = p_play and pos = p_pos and norm = p_norm;
  return coalesce(st, 'none');
end $$;
