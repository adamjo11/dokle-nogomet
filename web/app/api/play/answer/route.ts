import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";
import { stateFor, editionExists, DEFAULT_EDITION } from "@/lib/game";
import { limited } from "@/lib/ratelimit";

type Res = { o_pos: number; o_status: string; o_km: number; o_answer: string | null; o_total_km: number; o_finished: boolean; o_transport: string };

export async function POST(req: Request) {
  const me = await getUser(false);
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("ans:" + me.id, 40, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });

  const body = await req.json().catch(() => ({}));
  const edition = typeof body.edition === "string" ? body.edition : DEFAULT_EDITION;
  const pos = Number(body.pos);
  const answer = typeof body.answer === "string" ? body.answer.slice(0, 80) : "";
  if (!Number.isInteger(pos)) return NextResponse.json({ error: "neispravan zahtjev" }, { status: 400 });
  if (!(await editionExists(edition))) return NextResponse.json({ error: "nepoznata edicija" }, { status: 404 });

  const [pl] = await q<{ id: string }>(
    `select p.id from plays p join editions e on e.id = p.edition_id
      where p.user_id = $1 and e.slug = $2 and p.game_date = today_hr()`,
    [me.id, edition],
  );
  if (!pl) return NextResponse.json({ error: "partija nije započeta" }, { status: 409 });

  try {
    const [r] = await q<Res>("select * from submit_answer_at($1, $2, $3)", [pl.id, answer, pos]);
    const state = await stateFor(pl.id, me.id, edition);
    return NextResponse.json({
      result: { status: r.o_status, km: r.o_km, answer: r.o_answer, transport: r.o_transport, totalKm: r.o_total_km },
      state,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("pogrešno pitanje") || msg.includes("završena")) {
      return NextResponse.json({ error: "zastarjelo", state: await stateFor(pl.id, me.id, edition) }, { status: 409 });
    }
    console.error(e);
    return NextResponse.json({ error: "greška poslužitelja" }, { status: 500 });
  }
}
