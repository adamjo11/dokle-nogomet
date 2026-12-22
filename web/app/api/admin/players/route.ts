import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import { searchPlayers } from "@/lib/career";

export const dynamic = "force-dynamic";

const GAMES = ["karijera", "igrac"] as const;
const todayHr = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());
const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

// GET ?search=ime: pretraga igrača. GET ?date=YYYY-MM-DD: tko je igrač tog dana u obje igre + raspored unaprijed.
export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const u = new URL(req.url);
  const search = u.searchParams.get("search");
  if (search !== null) return NextResponse.json({ items: await searchPlayers(search) });
  const date = u.searchParams.get("date") ?? "";
  const day = validDate(date) ? date : null;
  const pick = day
    ? await q<{ game: string; id: number; name: string; country: string; clubs: string[]; chosen: boolean }>(
        `select g.game, p.id, p.name, p.country, p.clubs,
                exists (select 1 from scheduled_players s where s.game = g.game and s.game_date = $1::date) as chosen
           from (values ('karijera', career_player_of($1::date)), ('igrac', clue_player_of($1::date))) g(game, pid)
           join players p on p.id = g.pid`, [day])
    : [];
  const upcoming = await q<{ game: string; date: string; name: string; country: string }>(
    `select s.game, to_char(s.game_date, 'YYYY-MM-DD') as date, p.name, p.country
       from scheduled_players s join players p on p.id = s.player_id
      where s.game_date >= today_hr() order by s.game_date, s.game`);
  return NextResponse.json({ pick, upcoming });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { game?: string; date?: string; playerId?: number };
  const game = String(b.game ?? ""), date = String(b.date ?? ""), pid = Number(b.playerId);
  if (!(GAMES as readonly string[]).includes(game) || !validDate(date) || !Number.isInteger(pid)) return NextResponse.json({ error: "neispravan zahtjev" }, { status: 400 });
  if (date <= todayHr()) return NextResponse.json({ error: "Datum mora biti u budućnosti (od sutra); današnji igrač je već određen." }, { status: 400 });
  const [pl] = await q<{ id: number }>("select id from players where id = $1 and active", [pid]);
  if (!pl) return NextResponse.json({ error: "igrač ne postoji" }, { status: 404 });
  const other = game === "karijera" ? "igrac" : "karijera";
  const [clash] = await q<{ n: number }>("select 1 as n from scheduled_players where game = $1 and game_date = $2 and player_id = $3", [other, date, pid]);
  if (clash) return NextResponse.json({ error: "Isti igrač ne može biti u obje igre istog dana." }, { status: 400 });
  await q(`insert into scheduled_players(game, game_date, player_id) values ($1, $2, $3)
           on conflict (game, game_date) do update set player_id = excluded.player_id`, [game, date, pid]);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { game?: string; date?: string };
  const game = String(b.game ?? ""), date = String(b.date ?? "");
  if (!(GAMES as readonly string[]).includes(game) || !validDate(date) || date <= todayHr()) return NextResponse.json({ error: "neispravan zahtjev" }, { status: 400 });
  await q("delete from scheduled_players where game = $1 and game_date = $2", [game, date]);
  return NextResponse.json({ ok: true });
}
