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
