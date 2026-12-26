import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";
const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

// GET ?date=YYYY-MM-DD: moji rezultati tog dana u svim igrama (bez datuma: popis dana s partijama).
export async function GET(req: Request) {
  try {
    const me = await getUser(false);
    if (!me) return NextResponse.json({ days: [] });
    const days = (await q<{ d: string }>(
      `select to_char(d, 'YYYY-MM-DD') as d from (
         select game_date as d from plays where user_id = $1 and not archive
         union select play_date from career_plays where user_id = $1 and round = 0
         union select play_date from clue_plays where user_id = $1 and round = 0
         union select play_date from bingo_plays where user_id = $1 and round = 0
         union select play_date from quiz_plays where user_id = $1 and round = 0) x
       order by d desc limit 120`, [me.id])).map((r) => r.d);
    const date = new URL(req.url).searchParams.get("date") ?? "";
    if (!validDate(date)) return NextResponse.json({ days });

    const [today] = await q<{ d: string }>("select to_char(today_hr(), 'YYYY-MM-DD') as d");
    const isToday = today?.d === date;

    const [f] = await q<{ id: string; km: number; done: boolean; rank: number; of: number }>(
      `select p.id, p.total_km as km, p.finished_at is not null as done,
              1 + (select count(*) from plays o where o.edition_id = p.edition_id and o.game_date = p.game_date and not o.archive and o.finished_at is not null and o.total_km > p.total_km)::int as rank,
              (select count(*) from plays o where o.edition_id = p.edition_id and o.game_date = p.game_date and not o.archive and o.finished_at is not null)::int as of
         from plays p where p.user_id = $1 and not p.archive and p.game_date = $2::date`, [me.id, date]);
    const answers = f
      ? await q<{ pos: number; category: string; input: string | null; km: number; mult: number; status: string }>(
          `select pa.pos, c.name as category, coalesce(a.display, pa.raw_input) as input, pa.km, pa.mult::float as mult, pa.status
             from play_answers pa join categories c on c.id = pa.category_id left join answers a on a.id = pa.answer_id
            where pa.play_id = $1 order by pa.pos`, [f.id])
      : [];

    const clue = async (t: "career_plays" | "clue_plays") => {
      const [r] = await q<{ won: boolean; done: boolean; n: number; name: string | null }>(
        `select c.won, c.finished as done, coalesce(cardinality(c.guesses), 0) as n,
                case when c.finished then p.name end as name
           from ${t} c join players p on p.id = c.player_id where c.user_id = $1 and c.round = 0 and c.play_date = $2::date`, [me.id, date]);
      return r ?? null;
    };

    const [b] = await q<{ score: number; done: boolean; rank: number; of: number }>(
      `select b.score, b.finished as done,
              1 + (select count(*) from bingo_plays o where o.play_date = b.play_date and o.round = 0 and o.finished and o.score > b.score)::int as rank,
              (select count(*) from bingo_plays o where o.play_date = b.play_date and o.round = 0 and o.finished)::int as of
         from bingo_plays b where b.user_id = $1 and b.round = 0 and b.play_date = $2::date`, [me.id, date]);

    const kviz = await q<{ league: string; done: boolean; total: number; correct: number }>(
      `select p.league, p.finished as done, cardinality(p.qids) as total,
              (select count(*)::int from unnest(p.answers) with ordinality as a(ans, i) join quiz_questions z on z.id = p.qids[a.i] where z.correct = a.ans) as correct
         from quiz_plays p where p.user_id = $1 and p.round = 0 and p.play_date = $2::date order by p.league`, [me.id, date]);

    return NextResponse.json({
      days, date, isToday,
      finale: f ? { km: f.km, done: f.done, rank: f.done ? f.rank : null, of: f.of, answers } : null,
      karijera: await clue("career_plays"),
      igrac: await clue("clue_plays"),
      box: b ?? null,
      kviz,
    });
  } catch (e) {
    console.error("me/history:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "greška" }, { status: 500 });
  }
}
