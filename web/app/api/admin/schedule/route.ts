import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

function todayHr(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());
}

// GET: nadolazeći rasporedi. POST {slug,date}: zakaži kategoriju za dan. DELETE {slug,date}: ukloni.
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const rows = await q<{ date: string; slug: string; name: string }>(
    `select to_char(s.game_date,'YYYY-MM-DD') as date, c.slug, c.name
       from scheduled_categories s join categories c on c.id = s.category_id
      where s.game_date > (now() at time zone 'Europe/Zagreb')::date order by s.game_date, c.name`,
  );
  return NextResponse.json({ items: rows });
}

async function body(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { slug?: string; date?: string };
  return { slug: String(b.slug ?? ""), date: String(b.date ?? "") };
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const { slug, date } = await body(req);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= todayHr()) return NextResponse.json({ error: "Datum mora biti u budućnosti (od sutra)." }, { status: 400 });
  const c = await q<{ id: number; active: boolean }>(
    "select c.id, c.active from categories c join editions e on e.id = c.edition_id where e.slug = 'nogomet' and c.slug = $1", [slug]);
  if (!c.length) return NextResponse.json({ error: "Nepoznata kategorija." }, { status: 404 });
  if (!c[0].active) return NextResponse.json({ error: "Kategorija nije aktivna (treba barem 10 odgovora)." }, { status: 400 });
  const gen = await q("select 1 from daily_games d join editions e on e.id = d.edition_id where e.slug='nogomet' and d.game_date = $1::date", [date]);
  if (gen.length) return NextResponse.json({ error: "Igra za taj dan je već generirana." }, { status: 409 });
  const n = await q<{ n: number }>("select count(*)::int n from scheduled_categories where game_date = $1::date", [date]);
  if (n[0].n >= 8) return NextResponse.json({ error: "Za taj dan već ima 8 zakazanih kategorija." }, { status: 409 });
  await q("insert into scheduled_categories(edition_id, game_date, category_id) select e.id, $2::date, $1 from editions e where e.slug='nogomet' on conflict do nothing", [c[0].id, date]);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const { slug, date } = await body(req);
  await q(
    `delete from scheduled_categories s using categories c
      where c.id = s.category_id and c.slug = $1 and s.game_date = $2::date and s.game_date > (now() at time zone 'Europe/Zagreb')::date`,
    [slug, date],
  );
  return NextResponse.json({ ok: true });
}
