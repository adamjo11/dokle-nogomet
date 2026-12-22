import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import tags from "@/data/tags.json";

export const dynamic = "force-dynamic";

// Primjenjuje oznake iz web/data/tags.json na igrače (idempotentno).
export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const [r] = await q<{ r: Record<string, number> }>("select apply_tags($1::jsonb) as r", [JSON.stringify(tags)]);
  return NextResponse.json({ ok: true, counts: r.r });
}
