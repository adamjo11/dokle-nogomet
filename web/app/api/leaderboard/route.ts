import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { getUser } from "@/lib/session";
import { editionExists, DEFAULT_EDITION } from "@/lib/game";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const edition = url.searchParams.get("edition") ?? DEFAULT_EDITION;
  if (!(await editionExists(edition))) return NextResponse.json({ error: "nepoznata edicija" }, { status: 404 });
  const me = await getUser(false);
  const top = await q<{ place: number; display_name: string; total_km: number; user_id: string }>(
    `select place::int, display_name, total_km, user_id from daily_leaderboard
      where edition = $1 and game_date = today_hr() order by place, display_name limit 10`,
    [edition],
  );
  const [cnt] = await q<{ n: number }>(
    "select count(*)::int n from daily_leaderboard where edition = $1 and game_date = today_hr()",
    [edition],
  );
  const mine = me
    ? (
        await q<{ place: number; total_km: number }>(
          "select place::int, total_km from daily_leaderboard where edition = $1 and game_date = today_hr() and user_id = $2",
          [edition, me.id],
        )
      )[0] ?? null
    : null;
  return NextResponse.json({
    top: top.map((t) => ({ place: t.place, name: t.display_name, km: t.total_km, me: me?.id === t.user_id })),
    players: cnt.n,
    mine,
  });
}
