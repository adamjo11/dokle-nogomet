import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { archiveDate, badDate } from "@/lib/archive";
import { limited } from "@/lib/ratelimit";
import { bingoState } from "@/lib/bingo";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    const ad = await archiveDate((await req.clone().json().catch(() => ({}))).date);
    if (ad.bad) return badDate();
    if (limited("bingo:" + me.id, 60, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({ state: await bingoState(me.id, ad.date) });
  } catch (e) {
    console.error("bingo:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "igra nije dostupna" }, { status: 500 });
  }
}
