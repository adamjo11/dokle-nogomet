import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";
import { stateFor, editionExists, DEFAULT_EDITION, PREP_S } from "@/lib/game";
import { limited } from "@/lib/ratelimit";
import { archiveDate, badDate } from "@/lib/archive";

// Igrač je stisnuo "Iduće pitanje": sat iduđeg pitanja kreće tek sada.
export async function POST(req: Request) {
  const me = await getUser(false);
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("next:" + me.id, 40, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const edition = typeof body.edition === "string" ? body.edition : DEFAULT_EDITION;
  if (!(await editionExists(edition))) return NextResponse.json({ error: "nepoznata edicija" }, { status: 404 });
  const ad = await archiveDate(body.date);
  if (ad.bad) return badDate();
  const [pl] = await q<{ id: string }>("select id from play_for($1, $2, $3::date) where id is not null", [me.id, edition, ad.date]);
  if (!pl) return NextResponse.json({ error: "partija nije započeta" }, { status: 409 });
  await q("update plays set waiting = false, question_started_at = now() + make_interval(secs => $2) where id = $1 and waiting and finished_at is null", [pl.id, PREP_S]);
  return NextResponse.json({ state: await stateFor(pl.id, me.id, edition) });
}
