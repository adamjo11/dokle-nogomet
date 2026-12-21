import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";

export async function POST(req: Request) {
  const me = await getUser();
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("join:" + me.id, 10, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const code = typeof body.code === "string" ? body.code.trim().slice(0, 12) : "";
  try {
    await q("select join_league($1, $2)", [me.id, code]);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "liga s tim kodom ne postoji" }, { status: 404 });
  }
}
