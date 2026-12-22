import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { bingoStart, bingoState } from "@/lib/bingo";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    if (limited("bstart:" + me.id, 20, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
    await bingoStart(me.id);
    return NextResponse.json({ state: await bingoState(me.id) });
  } catch (e) {
    console.error("bingo/start:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "greška" }, { status: 500 });
  }
}
