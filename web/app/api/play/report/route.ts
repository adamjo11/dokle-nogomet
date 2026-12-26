import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";
import { limited } from "@/lib/ratelimit";
import { stateFor, editionExists, DEFAULT_EDITION } from "@/lib/game";

const finishedPlay = async (id: string) => !!(await q<{ f: boolean }>("select finished_at is not null as f from plays where id = $1", [id]))[0]?.f;

// Igrač prijavljuje svoj odgovor koji nije bio na popisu (0 bodova) na provjeru.
export async function POST(req: Request) {
  const me = await getUser(false);
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("rep:" + me.id, 20, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const edition = typeof body.edition === "string" ? body.edition : DEFAULT_EDITION;
  if (body.date) return NextResponse.json({ error: "u arhivi nije moguće prijaviti odgovor" }, { status: 403 });
  if (typeof body.text === "string" && Number.isInteger(Number(body.pos))) {
    if (!(await editionExists(edition))) return NextResponse.json({ error: "nepoznata edicija" }, { status: 404 });
    const [pt] = await q<{ id: string }>("select id from current_play($1, $2) where id is not null", [me.id, edition]);
    if (!pt) return NextResponse.json({ error: "partija nije započeta" }, { status: 409 });
    if (!(await finishedPlay(pt.id))) return NextResponse.json({ error: "prijava je moguća tek nakon završene partije" }, { status: 409 });
    const [rt] = await q<{ r: string }>("select report_miss($1, $2, $3) as r", [pt.id, Number(body.pos), body.text.slice(0, 80)]);
    return NextResponse.json({ result: rt.r });
  }
  const pos = Number(body.pos);
  if (!Number.isInteger(pos)) return NextResponse.json({ error: "neispravan zahtjev" }, { status: 400 });
  if (!(await editionExists(edition))) return NextResponse.json({ error: "nepoznata edicija" }, { status: 404 });
  const [pl] = await q<{ id: string }>("select id from current_play($1, $2) where id is not null", [me.id, edition]);
  if (!pl) return NextResponse.json({ error: "partija nije započeta" }, { status: 409 });
  if (!(await finishedPlay(pl.id))) return NextResponse.json({ error: "prijava je moguća tek nakon završene partije" }, { status: 409 });
  const [r] = await q<{ r: string }>("select report_answer($1, $2) as r", [pl.id, pos]);
  return NextResponse.json({ result: r.r, state: await stateFor(pl.id, me.id, edition) });
}
