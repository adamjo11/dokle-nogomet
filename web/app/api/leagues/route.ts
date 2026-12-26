import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";
import { DEFAULT_EDITION } from "@/lib/game";

const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

// GET ?date=YYYY-MM-DD (zadano: danas): moje lige s ljestvicom tog dana; prikazani su svi članovi.
export async function GET(req: Request) {
  const me = await getUser(false);
  if (!me) return NextResponse.json({ leagues: [] });
  const d = new URL(req.url).searchParams.get("date") ?? "";
  const [t0] = await q<{ d: string }>("select to_char(today_hr(), 'YYYY-MM-DD') as d");
  const date = validDate(d) && d <= t0.d ? d : t0.d;
  const leagues = await q<{ id: string; code: string; name: string; edition_id: number | null; owner: boolean }>(
    `select l.id, l.code, l.name, l.edition_id, l.owner_id = $1 as owner
       from leagues l join league_members m on m.league_id = l.id where m.user_id = $1 order by l.created_at`,
    [me.id],
  );
  const out = [];
  for (const l of leagues) {
    const board = await q<{ place: number | null; name: string; km: number | null; mine: boolean }>(
      `select case when p.id is null then null else rank() over (order by p.total_km desc nulls last, p.finished_at)::int end as place,
              u.display_name as name, p.total_km as km, u.id = $3 as mine
         from league_members m
         join users u on u.id = m.user_id
         left join plays p on p.user_id = m.user_id and p.game_date = $2::date and not p.archive and p.finished_at is not null
              and ($4::int is null or p.edition_id = $4::int)
        where m.league_id = $1
        order by place nulls last, u.display_name`,
      [l.id, date, me.id, l.edition_id],
    );
    out.push({ code: l.code, name: l.name, owner: l.owner, members: board.length, today: board });
  }
  return NextResponse.json({ leagues: out, date, today: t0.d });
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
