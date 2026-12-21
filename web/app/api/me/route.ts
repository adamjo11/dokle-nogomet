import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";
import { limited } from "@/lib/ratelimit";
import { googleConfigured } from "@/lib/google";

export async function GET() {
  const me = await getUser(false);
  return NextResponse.json({ name: me?.display_name ?? null, email: me?.email ?? null, signedIn: me?.signedIn ?? false, googleEnabled: googleConfigured() });
}

export async function POST(req: Request) {
  const me = await getUser();
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("me:" + me.id, 10, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.replace(/[<>]/g, "").trim().slice(0, 24) : "";
  if (name.length < 2) return NextResponse.json({ error: "ime je prekratko" }, { status: 400 });
  await q("update users set display_name = $1 where id = $2", [name, me.id]);
  return NextResponse.json({ ok: true, name });
}
