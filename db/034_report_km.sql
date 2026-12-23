-- Bodovi koje je igrač dobio priznavanjem prijave (prikazuju se u obavijesti)
alter table answer_reports add column if not exists km int;
