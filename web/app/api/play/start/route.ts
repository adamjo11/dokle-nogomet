import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { startOrGet, peekPlay, editionExists, DEFAULT_EDITION } from "@/lib/game";
import { limited } from "@/lib/ratelimit";
import { googleConfigured } from "@/lib/google";

export async function POST(req: Request) {
  try {
    return await handle(req);
  } catch (e) {
    console.error("play/start:", e instanceof Error ? e.message : e);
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
  if (body.peek === true) {
    const p = await peekPlay(me.id, edition);
    return NextResponse.json({ me: { display_name: me.display_name, signedIn: me.signedIn }, googleEnabled: googleConfigured(), edition, state: p.state, info: p.info });
  }
  const state = await startOrGet(me.id, edition);
  return NextResponse.json({ me: { display_name: me.display_name, signedIn: me.signedIn }, googleEnabled: googleConfigured(), edition, state });
}
