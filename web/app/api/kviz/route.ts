import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { quizStatus } from "@/lib/quiz";
import { archiveDate, badDate } from "@/lib/archive";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const me = await getUser(false);
    const ad = await archiveDate(new URL(req.url).searchParams.get("date"));
    if (ad.bad) return badDate();
    return NextResponse.json({ leagues: await quizStatus(me?.id ?? null, ad.date) });
  } catch (e) {
    console.error("kviz:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "nedostupno" }, { status: 500 });
  }
}
