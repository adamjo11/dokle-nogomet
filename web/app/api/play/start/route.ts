import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { startOrGet, peekPlay, editionExists, DEFAULT_EDITION } from "@/lib/game";
import { limited } from "@/lib/ratelimit";
import { googleConfigured } from "@/lib/google";
import { archiveDate, badDate } from "@/lib/archive";

export async function POST(req: Request) {
  try {
    return await handle(req);
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m.includes("već odigran") || m.includes("nije u arhivi")) return NextResponse.json({ error: m.includes("odigran") ? "taj dan je već odigran" : "datum nije u arhivi" }, { status: 409 });
    console.error("play/start:", m);
    return NextResponse.json({ error: "baza nije dostupna" }, { status: 500 });
  }
}

async function handle(req: Request) {
  const me = await getUser();
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("start:" + me.id, 30, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const edition = typeof body.edition === "string" ? body.edition : DEFAULT_EDITION;
  if (!(await editionExists(edition))) return NextResponse.json({ error: "nepoznata edicija" }, { status: 404 });
  const ad = await archiveDate(body.date);
  if (ad.bad) return badDate();
  if (body.peek === true) {
    const p = await peekPlay(me.id, edition, ad.date);
    return NextResponse.json({ me: { display_name: me.display_name, signedIn: me.signedIn }, googleEnabled: googleConfigured(), edition, state: p.state, info: p.info });
  }
  const state = await startOrGet(me.id, edition, ad.date);
  return NextResponse.json({ me: { display_name: me.display_name, signedIn: me.signedIn }, googleEnabled: googleConfigured(), edition, state });
}
