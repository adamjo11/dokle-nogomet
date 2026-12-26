import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const me = await getUser(false);
    if (!me) return NextResponse.json({ empty: true });
    const [f] = await q<{ n: string; best: number | null }>(
      "select count(*) as n, max(total_km) as best from plays where user_id = $1 and not archive and finished_at is not null", [me.id]);
    const clue = async (t: "career_plays" | "clue_plays") => {
      const [r] = await q<{ played: string; wins: string; avg: string | null }>(
        `select count(*) filter (where finished) as played, count(*) filter (where won) as wins,
                round(avg(cardinality(guesses)) filter (where won), 1)::text as avg from ${t} where user_id = $1 and round = 0`, [me.id]);
      return { played: Number(r.played), wins: Number(r.wins), avg: r.avg ? Number(r.avg) : null };
    };
    const [b] = await q<{ played: string; best: number | null }>(
      "select count(*) filter (where finished) as played, max(score) as best from bingo_plays where user_id = $1 and round = 0", [me.id]);
    const [since] = await q<{ d: string }>("select to_char(created_at, 'DD.MM.YYYY.') as d from users where id = $1", [me.id]);
    return NextResponse.json({
      since: since?.d ?? null,
      finale: { played: Number(f.n), best: f.best },
      karijera: await clue("career_plays"),
      igrac: await clue("clue_plays"),
      bingo: { played: Number(b.played), best: b.best },
    });
  } catch (e) {
    console.error("me/stats:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "nedostupno" }, { status: 500 });
  }
}
