import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { archiveDate, badDate } from "@/lib/archive";
import { bingoGiveUp, bingoState } from "@/lib/bingo";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    const ad = await archiveDate((await req.clone().json().catch(() => ({}))).date);
    if (ad.bad) return badDate();
    await bingoGiveUp(me.id, ad.date);
    return NextResponse.json({ state: await bingoState(me.id, ad.date) });
  } catch (e) {
    console.error("bingo/giveup:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "greška" }, { status: 500 });
  }
}
