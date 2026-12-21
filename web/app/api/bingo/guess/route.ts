import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { bingoGuess, bingoState } from "@/lib/bingo";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    if (limited("bguess:" + me.id, 40, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
    const b = await req.json().catch(() => ({}));
    const r = await bingoGuess(me.id, Number(b.cell), Number(b.playerId));
    return NextResponse.json({ result: r, state: await bingoState(me.id) });
  } catch (e) {
    console.error("bingo/guess:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "greška" }, { status: 500 });
  }
}
