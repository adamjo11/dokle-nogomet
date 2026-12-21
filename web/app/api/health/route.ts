import { NextResponse } from "next/server";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

// Dijagnostika: je li baza dostupna i učitana. Ne otkriva tajne.
export async function GET() {
  const hasUrl = Boolean(process.env.DATABASE_URL);
  try {
    const [r] = await q<{ answers: string; editions: string }>(
      "select (select count(*) from answers) as answers, (select count(*) from editions) as editions",
    );
    return NextResponse.json({ ok: true, hasUrl, answers: Number(r.answers), editions: Number(r.editions) });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    console.error("health: db error", err.code, err.message);
    return NextResponse.json(
      { ok: false, hasUrl, code: err.code ?? null, message: String(err.message ?? "").replace(/postgres(ql)?:\/\/\S+/gi, "[url]").slice(0, 160) },
      { status: 500 },
    );
  }
}
