import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import { bingoOptions, gridInfo, type Crit, type Grid } from "@/lib/bingo";

export const dynamic = "force-dynamic";

const todayHr = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());
const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

// GET: opcije (klubovi/države) + rasporedene mreže. POST {date,rows,cols,preview?}: provjeri/spremi mrežu za dan. DELETE {date}: ukloni.
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const upcoming = await q<{ date: string; grid: Grid }>(
    `select seed as date, grid from bingo_grids where seed ~ '^\\d{4}-\\d{2}-\\d{2}$' and seed >= to_char(today_hr(), 'YYYY-MM-DD') order by seed`);
  return NextResponse.json({ options: await bingoOptions(), upcoming });
}

function crits(x: unknown, opt: { clubs: Set<string>; countries: Set<string>; tags: Set<string> }): Crit[] | null {
  if (!Array.isArray(x) || x.length !== 3) return null;
  const out: Crit[] = [];
  for (const c of x as { kind?: string; value?: string }[]) {
    const value = String(c?.value ?? "").trim();
    if (c?.kind === "club" && opt.clubs.has(value)) out.push({ kind: "club", value });
    else if (c?.kind === "country" && opt.countries.has(value)) out.push({ kind: "country", value });
    else if (c?.kind === "tag" && opt.tags.has(value)) out.push({ kind: "tag", value });
    else return null;
  }
  return out;
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { date?: string; rows?: unknown; cols?: unknown; preview?: boolean };
  const date = String(b.date ?? "");
  if (!validDate(date)) return NextResponse.json({ error: "Odaberi datum." }, { status: 400 });
  if (date <= todayHr()) return NextResponse.json({ error: "Datum mora biti u budućnosti (od sutra); današnja mreža je već određena." }, { status: 400 });
  const o = await bingoOptions();
  const opt = { clubs: new Set(o.clubs.map((x) => x.v)), countries: new Set(o.countries.map((x) => x.v)), tags: new Set(o.tags.map((x) => x.v)) };
  const rows = crits(b.rows, opt), cols = crits(b.cols, opt);
  if (!rows || !cols) return NextResponse.json({ error: "Svih 6 uvjeta mora biti odabrano iz popisa (klub, država ili oznaka)." }, { status: 400 });
  const all = [...rows, ...cols].map((c) => c.kind + ":" + c.value);
  if (new Set(all).size !== 6) return NextResponse.json({ error: "Uvjeti se ne smiju ponavljati." }, { status: 400 });
  const grid: Grid = { rows, cols };
  const info = await gridInfo(grid);
  if (!info.solvable) return NextResponse.json({ error: "Ova mreža nije rješiva: neko polje nema igrača ili se igrači moraju ponavljati.", ...info }, { status: 400 });
  if (b.preview) return NextResponse.json({ ...info });
  await q(`insert into bingo_grids(seed, grid) values ($1, $2::jsonb) on conflict (seed) do update set grid = excluded.grid`, [date, JSON.stringify(grid)]);
  return NextResponse.json({ saved: true, ...info });
}

export async function DELETE(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { date?: string };
  const date = String(b.date ?? "");
  if (!validDate(date) || date <= todayHr()) return NextResponse.json({ error: "neispravan zahtjev" }, { status: 400 });
  await q("delete from bingo_grids where seed = $1", [date]);
  return NextResponse.json({ ok: true });
}
