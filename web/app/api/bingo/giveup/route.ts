import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { bingoGiveUp, bingoState } from "@/lib/bingo";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    await bingoGiveUp(me.id);
    return NextResponse.json({ state: await bingoState(me.id) });
  } catch (e) {
    console.error("bingo/giveup:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "greška" }, { status: 500 });
  }
}
