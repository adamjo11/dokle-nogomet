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
