import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";

// Napusti ligu; ako nitko ne ostane, liga se briše.
export async function POST(req: Request) {
  const me = await getUser(false);
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("leave:" + me.id, 10, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const code = typeof body.code === "string" ? body.code.trim().slice(0, 12) : "";
  const [l] = await q<{ id: string }>("select id from leagues where code = $1", [code]);
  if (!l) return NextResponse.json({ error: "liga ne postoji" }, { status: 404 });
  await q("delete from league_members where league_id = $1 and user_id = $2", [l.id, me.id]);
  await q("delete from leagues where id = $1 and not exists (select 1 from league_members where league_id = $1)", [l.id]);
  return NextResponse.json({ ok: true });
}
