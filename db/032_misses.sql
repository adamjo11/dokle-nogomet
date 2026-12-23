-- Neprepoznati pokušaji (igrač je mogao upisati drugi odgovor) čuvaju se da ih se može prijaviti nakon partije.
create table if not exists play_misses (
  play_id  uuid not null references plays(id) on delete cascade,
  pos      int  not null,
  raw      text not null,
  norm     text not null,
  reported boolean not null default false,
  primary key (play_id, pos, norm)
);

create or replace function note_miss(p_play uuid, p_raw text) returns void
language plpgsql as $$
declare pl plays%rowtype; n text;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is not null then return; end if;
  n := left(norm_text(p_raw), 60);
  if length(n) < 2 then return; end if;
  insert into play_misses(play_id, pos, raw, norm) values (p_play, pl.current_pos, left(btrim(p_raw), 60), n)
    on conflict do nothing;
end $$;

create or replace function report_miss(p_play uuid, p_pos int, p_norm text) returns text
language plpgsql as $$
declare pl plays%rowtype; m play_misses%rowtype; cat int; aid bigint; st text;
begin
  select * into pl from plays where id = p_play;
  if not found or pl.finished_at is null then return 'none'; end if;
  select * into m from play_misses where play_id = p_play and pos = p_pos and norm = p_norm;
  if not found then return 'none'; end if;
  select category_id into cat from daily_game_categories
   where edition_id = pl.edition_id and game_date = pl.game_date and pos = p_pos;
  aid := match_answer(cat, m.norm);
  if aid is null then
    insert into answers(category_id, display, norm, status) values (cat, m.raw, m.norm, 'pending')
      on conflict (category_id, norm) do nothing returning id into aid;
    if aid is null then select id into aid from answers where category_id = cat and norm = m.norm; end if;
    insert into answer_aliases values (cat, m.norm, aid) on conflict do nothing;
  end if;
  select status into st from answers where id = aid;
  if st = 'pending' then update answers set hits = hits + 1 where id = aid; end if;
  perform add_report(pl.user_id, cat, aid, m.raw, m.norm, coalesce(st, 'pending'));
  update play_misses set reported = true where play_id = p_play and pos = p_pos and norm = p_norm;
  return coalesce(st, 'none');
end $$;
