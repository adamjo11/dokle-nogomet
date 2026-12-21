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
