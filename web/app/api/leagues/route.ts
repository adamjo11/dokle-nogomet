import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { DEFAULT_EDITION } from "@/lib/game";

export async function GET() {
  const me = await getUser(false);
  if (!me) return NextResponse.json({ leagues: [] });
  const leagues = await q<{ id: string; code: string; name: string; members: number }>(
    `select l.id, l.code, l.name, (select count(*)::int from league_members x where x.league_id = l.id) as members
       from leagues l join league_members m on m.league_id = l.id where m.user_id = $1 order by l.created_at`,
    [me.id],
  );
  const out = [];
  for (const l of leagues) {
    const board = await q<{ place: number; display_name: string; total_km: number }>(
      `select place::int, display_name, total_km from league_daily_leaderboard
        where league_id = $1 and game_date = today_hr() order by place, display_name limit 10`,
      [l.id],
    );
    out.push({ code: l.code, name: l.name, members: l.members, today: board.map((b) => ({ place: b.place, name: b.display_name, km: b.total_km })) });
  }
  return NextResponse.json({ leagues: out });
}

export async function POST(req: Request) {
  const me = await getUser();
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("league:" + me.id, 5, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.replace(/[<>]/g, "").trim().slice(0, 40) : "";
  if (name.length < 2) return NextResponse.json({ error: "naziv je prekratak" }, { status: 400 });
  const [r] = await q<{ code: string }>("select create_league($1, $2, $3) as code", [me.id, name, DEFAULT_EDITION]);
  return NextResponse.json({ code: r.code });
}
