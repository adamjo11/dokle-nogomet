import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { searchPlayers } from "@/lib/career";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const me = await getUser(false);
    const key = "csearch:" + (me?.id ?? req.headers.get("x-forwarded-for") ?? "anon");
    if (limited(key, 120, 60_000)) return NextResponse.json({ items: [] }, { status: 429 });
    const term = new URL(req.url).searchParams.get("q") ?? "";
    return NextResponse.json({ items: await searchPlayers(term) });
  } catch (e) {
    console.error("karijera/search:", e instanceof Error ? e.message : e);
    return NextResponse.json({ items: [] }, { status: 500 });
  }
}
