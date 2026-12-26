import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

const todayHr = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());
const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

// GET ?date=YYYY-MM-DD: tko je tog dana igrao i što (bez e-mail adresa).
export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const d = new URL(req.url).searchParams.get("date") ?? "";
  const day = validDate(d) ? d : todayHr();

  const [fin, car, clue, box, quiz] = await Promise.all([
    q<{ user_id: string; km: number; done: boolean }>("select user_id, total_km as km, finished_at is not null as done from plays where game_date = $1::date and not archive", [day]),
    q<{ user_id: string; won: boolean; done: boolean; n: number }>("select user_id, won, finished as done, coalesce(array_length(guesses, 1), 0) as n from career_plays where play_date = $1::date and round = 0", [day]),
    q<{ user_id: string; won: boolean; done: boolean; n: number }>("select user_id, won, finished as done, coalesce(array_length(guesses, 1), 0) as n from clue_plays where play_date = $1::date and round = 0", [day]),
    q<{ user_id: string; score: number; done: boolean }>("select user_id, score, finished as done from bingo_plays where play_date = $1::date and round = 0", [day]),
    q<{ user_id: string; league: string; done: boolean }>("select user_id, league, finished as done from quiz_plays where play_date = $1::date and round = 0", [day]),
  ]);

  type Row = { id: string; name: string; google: boolean; finale?: { km: number; done: boolean }; karijera?: { won: boolean; done: boolean; n: number }; igrac?: { won: boolean; done: boolean; n: number }; box?: { score: number; done: boolean }; kviz?: { league: string; done: boolean }[] };
  const map = new Map<string, Row>();
  const row = (id: string): Row => { let r = map.get(id); if (!r) { r = { id, name: "", google: false }; map.set(id, r); } return r; };
  fin.forEach((x) => (row(x.user_id).finale = { km: x.km, done: x.done }));
  car.forEach((x) => (row(x.user_id).karijera = { won: x.won, done: x.done, n: x.n }));
  clue.forEach((x) => (row(x.user_id).igrac = { won: x.won, done: x.done, n: x.n }));
  box.forEach((x) => (row(x.user_id).box = { score: x.score, done: x.done }));
  quiz.forEach((x) => ((row(x.user_id).kviz ??= []).push({ league: x.league, done: x.done })));

  const ids = [...map.keys()];
  const users = ids.length ? await q<{ id: string; display_name: string; google: boolean }>("select id, display_name, google_sub is not null as google from users where id = any($1::uuid[])", [ids]) : [];
  users.forEach((u) => { const r = map.get(u.id); if (r) { r.name = u.display_name; r.google = u.google; } });

  const items = [...map.values()].sort((a, b) => (b.finale?.km ?? -1) - (a.finale?.km ?? -1) || a.name.localeCompare(b.name));
  return NextResponse.json({ date: day, total: items.length, registered: items.filter((i) => i.google).length, items });
}
