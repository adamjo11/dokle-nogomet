import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { board, isGame } from "@/lib/boards";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ game: string }> }) {
  try {
    const { game } = await ctx.params;
    if (!isGame(game)) return NextResponse.json({ error: "nepoznata igra" }, { status: 404 });
    const me = await getUser();
    if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
    if (limited("board:" + me.id, 60, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
    return NextResponse.json(await board(game, me.id));
  } catch (e) {
    console.error("board:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "ljestvica nije dostupna" }, { status: 500 });
  }
}
