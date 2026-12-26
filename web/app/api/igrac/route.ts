import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { archiveDate, badDate } from "@/lib/archive";
import { buildClueState } from "@/lib/clue";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    if (limited("clue:" + me.id, 60, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
    const body = await req.json().catch(() => ({}));
    const ad = await archiveDate(body.date);
    if (ad.bad) return badDate();
    return NextResponse.json({ me: { display_name: me.display_name, signedIn: me.signedIn }, state: await buildClueState(me.id, ad.date) });
  } catch (e) {
    console.error("igrac:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "igra nije dostupna" }, { status: 500 });
  }
}
