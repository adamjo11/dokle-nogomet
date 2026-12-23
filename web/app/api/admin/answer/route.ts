import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const id = Number(body.id);
  const action = body.action;
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "neispravan id" }, { status: 400 });

  const [cur] = await q<{ category_id: number; status: string }>("select category_id, status from answers where id = $1", [id]);
  if (!cur) return NextResponse.json({ error: "odgovor ne postoji" }, { status: 404 });
  if (cur.status !== "pending") return NextResponse.json({ error: "odgovor više nije na čekanju" }, { status: 409 });

  // ispravak načina pisanja (npr. "Victor munoz" -> "Victor Munoz"); prepoznavanje ostaje isto jer se ne mijenja norm
  const fixed = typeof body.display === "string" ? body.display.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 60) : "";
  if (fixed && action !== "reject") await q("update answers set display = $2 where id = $1", [id, fixed]);

  if (action === "approve") {
    const km = body.km === undefined || body.km === null ? null : Number(body.km);
    if (km !== null) {
      if (![20, 40, 80, 120, 160, 200, 300].includes(km)) return NextResponse.json({ error: "neispravna razina bodova" }, { status: 400 });
      await q("select set_answer_tier($1, $2)", [id, km]);
    }
    await q("select decide_reports($1, 'approved', null, null)", [id]);
    await q("select approve_answer($1)", [id]);
    await q("update answer_reports set km = km_for_share(answer_share($1)) where answer_id = $1 and status = 'approved' and km is null", [id]);
  } else if (action === "reject") {
    const reason = typeof body.reason === "string" ? body.reason.replace(/[<>]/g, "").trim().slice(0, 300) : "";
    await q("select decide_reports($1, 'rejected', $2, null)", [id, reason || "Odgovor nije prihvaćen jer nije točan za ovu kategoriju."]);
    await q("select reject_answer($1)", [id]);
  } else if (action === "merge") {
    const into = Number(body.into);
    if (!Number.isInteger(into) || into <= 0 || into === id) return NextResponse.json({ error: "neispravan cilj spajanja" }, { status: 400 });
    // spajati se smije samo u odobreni odgovor iz iste kategorije
    const [t] = await q<{ category_id: number; status: string }>("select category_id, status from answers where id = $1", [into]);
    if (!t || t.category_id !== cur.category_id || t.status !== "approved")
      return NextResponse.json({ error: "cilj mora biti odobren odgovor iz iste kategorije" }, { status: 400 });
    const [tg] = await q<{ display: string }>("select display from answers where id = $1", [into]);
    await q("select decide_reports($1, 'approved', null, $2)", [id, tg?.display ?? null]);
    await q("select approve_answer($1, $2)", [id, into]);
    await q("update answer_reports set km = km_for_share(answer_share($1)), answer_id = $1 where answer_id = $2 and status = 'approved' and km is null", [into, id]);
  } else {
    return NextResponse.json({ error: "nepoznata radnja" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
