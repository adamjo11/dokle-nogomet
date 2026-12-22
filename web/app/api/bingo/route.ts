import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { bingoState, newBingoRound } from "@/lib/bingo";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    if (limited("bingo:" + me.id, 60, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
    const body = await req.json().catch(() => ({}));
    if (body.fresh === true) await newBingoRound(me.id);
    return NextResponse.json({ state: await bingoState(me.id) });
  } catch (e) {
    console.error("bingo:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "igra nije dostupna" }, { status: 500 });
  }
}
