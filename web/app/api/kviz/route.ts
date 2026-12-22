import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { quizStatus } from "@/lib/quiz";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const me = await getUser(false);
    return NextResponse.json({ leagues: await quizStatus(me?.id ?? null) });
  } catch (e) {
    console.error("kviz:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "nedostupno" }, { status: 500 });
  }
}
