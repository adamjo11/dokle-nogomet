-- 021_custom.sql — kategorije koje admin dodaje ručno + zakazivanje kategorija za dan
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
