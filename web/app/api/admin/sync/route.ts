import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import nogomet from "@/data/nogomet.json";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Učitava kurirani popis odgovora iz repozitorija (web/data/nogomet.json) u bazu. Idempotentno.
export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  try {
    const [r] = await q<{ r: unknown }>("select sync_edition($1::jsonb) as r", [JSON.stringify(nogomet)]);
    return NextResponse.json({ ok: true, result: r.r });
  } catch (e) {
    console.error("admin/sync:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "sinkronizacija nije uspjela (je li pokrenuta migracija 008?)" }, { status: 500 });
  }
}
