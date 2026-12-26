import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { archiveDate, badDate } from "@/lib/archive";
import { answerQuiz, isLeague } from "@/lib/quiz";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    if (limited("kviz-a:" + me.id, 60, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
    const b = (await req.json().catch(() => ({}))) as { league?: string; pos?: number; choice?: number; date?: string };
    if (!isLeague(b.league) || !Number.isInteger(b.pos)) return NextResponse.json({ error: "neispravan zahtjev" }, { status: 400 });
    const ad = await archiveDate(b.date);
    if (ad.bad) return badDate();
    const r = await answerQuiz(me.id, b.league, b.pos as number, Number(b.choice), ad.date);
    if (!r.state) return NextResponse.json({ error: "nema kviza" }, { status: 404 });
    return NextResponse.json({ state: r.state }, { status: r.conflict ? 409 : 200 });
  } catch (e) {
    console.error("kviz/answer:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "kviz nije dostupan" }, { status: 500 });
  }
}
