-- Alias koji pokazuje na krivi odgovor, a postoji odgovor s tim kanonskim imenom (blokira sinkronizaciju)
delete from answer_aliases al
 using answers a
 where al.answer_id = a.id and a.norm <> al.alias_norm
   and exists (select 1 from answers b where b.category_id = al.category_id and b.norm = al.alias_norm);
insert into answer_aliases(category_id, alias_norm, answer_id)
  select category_id, norm, id from answers on conflict do nothing;
