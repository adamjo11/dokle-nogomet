import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";
import { stateFor, editionExists, DEFAULT_EDITION } from "@/lib/game";
import { limited } from "@/lib/ratelimit";
import { archiveDate, badDate } from "@/lib/archive";

type Res = { o_pos: number; o_status: string; o_km: number; o_answer: string | null; o_total_km: number; o_finished: boolean; o_transport: string; o_mult: string };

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

  const ad = await archiveDate(body.date);
  if (ad.bad) return badDate();
  const [pl] = await q<{ id: string }>(
    `select id from play_for($1, $2, $3::date) where id is not null`,
    [me.id, edition, ad.date],
  );
  if (!pl) return NextResponse.json({ error: "partija nije započeta" }, { status: 409 });

  const [wt] = await q<{ waiting: boolean }>("select waiting from plays where id = $1", [pl.id]);
  const [early] = await q<{ early: boolean }>("select question_started_at > now() as early from plays where id = $1", [pl.id]);
  if (wt?.waiting || early?.early) return NextResponse.json({ error: "zastarjelo", state: await stateFor(pl.id, me.id, edition) }, { status: 409 });

  try {
    let text = answer;
    const aid = typeof body.answerId === "string" && /^\d{1,18}$/.test(body.answerId) ? body.answerId : null;
    if (aid) {
      const [d] = await q<{ d: string | null }>("select answer_display_for($1, $2::bigint) as d", [pl.id, aid]);
      if (d?.d) text = d.d;
    } else if (body.force !== true && body.noSuggest !== true) {
      const [sg] = await q<{ answer_id: string; display: string }>("select * from suggest_for($1, $2)", [pl.id, answer]);
      if (sg) return NextResponse.json({ suggest: { id: String(sg.answer_id), display: sg.display } });
    }
    if (!aid && body.force !== true) {
      // nepoznat odgovor ne troši pitanje: igrač može upisati drugi dok ima vremena
      const [pr] = await q<{ r: string }>("select probe_answer($1, $2) as r", [pl.id, text]);
      if (pr?.r === "retry") { await q("select note_miss($1, $2)", [pl.id, text]); return NextResponse.json({ retry: { text } }); }
    }
    const [r] = await q<Res>("select * from submit_answer_at($1, $2, $3)", [pl.id, text, pos]);
    if (!r.o_finished) await q("update plays set waiting = true where id = $1 and finished_at is null", [pl.id]);
    const state = await stateFor(pl.id, me.id, edition);
    return NextResponse.json({
      result: { pos, status: r.o_status, km: r.o_km, answer: r.o_answer, transport: r.o_transport, mult: Number(r.o_mult), totalKm: r.o_total_km },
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
