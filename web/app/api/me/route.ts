import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";
import { limited } from "@/lib/ratelimit";
import { googleConfigured } from "@/lib/google";
import { AVATARS } from "@/lib/avatars";

export async function GET() {
  const me = await getUser(false);
  const av = me ? (await q<{ avatar: string | null }>("select avatar from users where id = $1", [me.id]))[0]?.avatar ?? null : null;
  return NextResponse.json({ name: me?.display_name ?? null, email: me?.email ?? null, signedIn: me?.signedIn ?? false, googleEnabled: googleConfigured(), avatar: av });
}

export async function POST(req: Request) {
  const me = await getUser();
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("me:" + me.id, 10, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const out: { ok: true; name?: string; avatar?: string | null } = { ok: true };
  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 24) : "";
    if (name.length < 2) return NextResponse.json({ error: "ime je prekratko (najmanje 2 znaka)" }, { status: 400 });
    await q("update users set display_name = $1 where id = $2", [name, me.id]);
    out.name = name;
  }
  if (body.avatar !== undefined) {
    const a = body.avatar === null || body.avatar === "" ? null : String(body.avatar);
    if (a !== null && !AVATARS.includes(a)) return NextResponse.json({ error: "nepoznat avatar" }, { status: 400 });
    await q("update users set avatar = $1 where id = $2", [a, me.id]);
    out.avatar = a;
  }
  if (out.name === undefined && out.avatar === undefined) return NextResponse.json({ error: "ništa za spremiti" }, { status: 400 });
  return NextResponse.json(out);
}
