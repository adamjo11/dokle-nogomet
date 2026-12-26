import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

export type ArchState = "new" | "playing" | "done" | "regular" | "na";
export type ArchDay = { date: string; finale: ArchState; karijera: ArchState; igrac: ArchState; bingo: ArchState; kviz: { state: ArchState; done: number; total: number } };

// Popis dana u arhivi (od 23.12.2026. do jučer) sa stanjem svake igre za ovog igrača.
// "regular" = taj dan je odigran u svoje vrijeme (ne može se ponovno igrati), "na" = nema sadržaja.
export async function GET() {
  try {
    const me = await getUser(false);
    const days = await q<{ d: string }>(
      "select to_char(g, 'YYYY-MM-DD') as d from generate_series(today_hr() - 1, archive_start(), interval '-1 day') g");
    const has = await q<{ d: string }>(
      "select to_char(game_date, 'YYYY-MM-DD') as d from daily_game_categories where game_date >= archive_start() and game_date < today_hr() group by 1 having count(*) > 0");
    const hasFinale = new Set(has.map((x) => x.d));
    const uid = me?.id ?? null;
    const [fin, car, clue, bin, quiz] = uid ? await Promise.all([
      q<{ d: string; archive: boolean; done: boolean }>("select to_char(game_date,'YYYY-MM-DD') as d, archive, finished_at is not null as done from plays where user_id = $1 and game_date >= archive_start() and game_date < today_hr()", [uid]),
      q<{ d: string; round: number; done: boolean }>("select to_char(play_date,'YYYY-MM-DD') as d, round, finished as done from career_plays where user_id = $1 and play_date >= archive_start() and play_date < today_hr()", [uid]),
      q<{ d: string; round: number; done: boolean }>("select to_char(play_date,'YYYY-MM-DD') as d, round, finished as done from clue_plays where user_id = $1 and play_date >= archive_start() and play_date < today_hr()", [uid]),
      q<{ d: string; round: number; done: boolean; started: boolean }>("select to_char(play_date,'YYYY-MM-DD') as d, round, finished as done, started_at is not null as started from bingo_plays where user_id = $1 and play_date >= archive_start() and play_date < today_hr()", [uid]),
      q<{ d: string; round: number; done: boolean }>("select to_char(play_date,'YYYY-MM-DD') as d, round, finished as done from quiz_plays where user_id = $1 and play_date >= archive_start() and play_date < today_hr()", [uid]),
    ]) : [[], [], [], [], []] as [never[], never[], never[], never[], never[]];
    const st = (rows: { d: string; round?: number; archive?: boolean; done: boolean; started?: boolean }[], d: string): ArchState => {
      const r = rows.filter((x) => x.d === d);
      if (!r.length) return "new";
      if (r.some((x) => (x.archive === undefined ? x.round === 0 : !x.archive))) return "regular";
      const a = r[0];
      return a.done ? "done" : a.started === false ? "new" : "playing";
    };
    const out: ArchDay[] = days.map(({ d }) => {
      const qs = quiz.filter((x) => x.d === d);
      const reg = qs.some((x) => x.round === 0);
      const done = qs.filter((x) => x.done).length;
      return {
        date: d,
        finale: hasFinale.has(d) ? st(fin, d) : "na",
        karijera: st(car, d), igrac: st(clue, d), bingo: st(bin, d),
        kviz: { state: reg ? "regular" : done === 6 ? "done" : qs.length ? "playing" : "new", done: qs.filter((x) => x.done).length, total: 6 },
      };
    });
    return NextResponse.json({ days: out });
  } catch (e) {
    console.error("archive:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "nedostupno" }, { status: 500 });
  }
}
