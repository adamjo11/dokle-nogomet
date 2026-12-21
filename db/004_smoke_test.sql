-- 004_smoke_test.sql — brza provjera cijele logike (pokreni na praznoj testnoj bazi)
\set ON_ERROR_STOP on
do $$
declare
  u uuid; pl plays; q record; r record; ans text; i int := 0; cnt int; code text; u2 uuid; lid uuid; pid bigint;
begin
  insert into users(display_name) values ('Test Igrač') returning id into u;
  pl := start_play(u, 'nogomet');
  select count(*) into cnt from daily_game_categories where edition_id = pl.edition_id and game_date = pl.game_date;
  assert cnt = 8, 'dnevni izazov mora imati 8 kategorija';

  loop
    select * into q from current_question(pl.id);
    exit when q.finished;
    i := i + 1;
    -- prvi odgovor iz kategorije; 3. pitanje nepoznat odgovor, 4. prazno
    select a.display into ans from answers a join daily_game_categories d on d.category_id = a.category_id
      where d.edition_id = pl.edition_id and d.game_date = pl.game_date and d.pos = q.pos
      order by a.prior_weight desc limit 1;
    if i = 3 then ans := 'xyzzy nepostojeci';                 -- nepoznat odgovor
    elsif i = 4 then ans := '';                                  -- prazno
    end if;
    select * into r from submit_answer(pl.id, ans);
    raise notice 'pitanje % [%] "%" -> % +% km (ukupno %)', i, q.category, ans, r.o_status, r.o_km, r.o_total_km;
    if i = 3 then assert r.o_status = 'pending' and r.o_km = 120, 'nepoznat odgovor => pending'; end if;
    if i = 4 then assert r.o_status = 'empty' and r.o_km = 0; end if;
  end loop;
  assert i = 8, 'treba biti 8 pitanja';

  -- kasni odgovor: nova partija s pomaknutim satom
  insert into users(display_name) values ('Kasni') returning id into u2;
  pl := start_play(u2, 'nogomet');
  update plays set question_started_at = now() - interval '60 seconds' where id = pl.id;
  select * into r from submit_answer(pl.id, 'bilo što');
  assert r.o_status = 'late' and r.o_km = 0, 'kasni odgovor => 0';

  -- moderacija: odobri nepoznati odgovor
  update plays set total_km = total_km where id = pl.id;
  pid := (select answer_id from play_answers where status = 'pending' order by pos desc limit 1);
  perform approve_answer(pid);
  assert (select status from answers where id = pid) = 'approved', 'odobreno';
  assert (select status from play_answers where answer_id = pid limit 1) = 'matched', 'bodovi preračunati';
  -- spajanje: nepoznata varijanta postaje alias postojećeg odgovora
  pid := (select answer_id from play_answers where status = 'pending' limit 1);
  if pid is not null then
    perform approve_answer(pid, (select id from answers where norm = 'luka modric'));
    assert not exists (select 1 from answers where id = pid), 'spojeno';
  end if;
  -- približno prepoznavanje (tipfeleri)
  assert match_answer((select id from categories where slug like 'hrvatski-nogometas%'), 'modri') = (select id from answers where norm = 'luka modric'), 'tipfeler modri';
  assert match_answer((select id from categories where slug like 'hrvatski-nogometas%'), 'davor sukr') is not null, 'tipfeler davor sukr';
  assert match_answer((select id from categories where slug like 'hrvatski-nogometas%'), 'gotovo sigurno nepoznato') is null;

  -- ljestvica, liga, streak
  assert (select count(*) from daily_leaderboard) >= 1;
  code := create_league(u, 'Ekipa', 'nogomet');
  lid := join_league(u2, code);
  assert (select count(*) from league_members where league_id = lid) = 2;
  assert user_streak(u, 'nogomet') = 1, 'streak = 1';
  raise notice 'SVE OK (liga %)', code;
end $$;
