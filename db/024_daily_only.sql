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
