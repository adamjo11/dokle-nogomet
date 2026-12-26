import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { archiveDate, badDate } from "@/lib/archive";
import { buildClueState, submitClueGuess } from "@/lib/clue";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    if (limited("clueguess:" + me.id, 30, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
    const body = await req.json().catch(() => ({}));
    const ad = await archiveDate(body.date);
    if (ad.bad) return badDate();
    const id = Number(body.playerId);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "neispravan igrač" }, { status: 400 });
    const r = await submitClueGuess(me.id, id, ad.date);
    if (r === "unknown") return NextResponse.json({ error: "nepoznat igrač" }, { status: 404 });
    return NextResponse.json({ result: r, state: await buildClueState(me.id, ad.date) }, { status: r === "ok" ? 200 : 409 });
  } catch (e) {
    console.error("igrac/guess:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "greška" }, { status: 500 });
  }
}
