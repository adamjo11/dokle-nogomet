import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { isLeague, peekQuiz, startQuiz } from "@/lib/quiz";

export const dynamic = "force-dynamic";

// {league, peek:true}: stanje bez pokretanja sata. {league}: pokreće (ili vraća) današnji kviz.
export async function POST(req: Request) {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    if (limited("kviz:" + me.id, 60, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
    const b = (await req.json().catch(() => ({}))) as { league?: string; peek?: boolean };
    if (!isLeague(b.league)) return NextResponse.json({ error: "nepoznata liga" }, { status: 404 });
    if (b.peek === true) return NextResponse.json({ ...(await peekQuiz(me.id, b.league)) });
    const state = await startQuiz(me.id, b.league);
    if (!state) return NextResponse.json({ error: "kviz nije spreman" }, { status: 404 });
    return NextResponse.json({ state });
  } catch (e) {
    console.error("kviz/play:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "kviz nije dostupan" }, { status: 500 });
  }
}
