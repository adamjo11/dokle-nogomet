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
