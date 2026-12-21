-- 006_pending_km.sql — nepoznat odgovor ne smije vrijediti više od čestog točnog (inače se isplati upisivati nasumično).
-- Privremeno dobiva malo koraka; kad ga moderator odobri, approve_answer() preračuna na pravu rijetkost, a reject_answer() na 0.
update editions set pending_km = 25;
alter table editions alter column pending_km set default 25;
