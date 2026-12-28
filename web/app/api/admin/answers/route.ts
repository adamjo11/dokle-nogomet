import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import { tierWeights, TIERS } from "@/lib/tierweights";

export const dynamic = "force-dynamic";

// Svi odobreni odgovori s trenutnim bodovima (koracima) po kategoriji.
export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const slug = new URL(req.url).searchParams.get("category");
  const cats = await q<{ slug: string; name: string; n: number; game_date: string | null }>(
    `select c.slug, c.name, (select count(*)::int from answers a where a.category_id = c.id and a.status = 'approved') as n,
            (select min(to_char(d.game_date, 'YYYY-MM-DD')) from daily_game_categories d
              where d.category_id = c.id and d.edition_id = c.edition_id and d.game_date >= today_hr()) as game_date
       from categories c join editions e on e.id = c.edition_id where e.slug = 'nogomet' order by c.id`,
  );
  if (!slug) return NextResponse.json({ categories: cats });
  const rows = await q<{ id: string; display: string; hits: string; prior: number; km: number; percent: string }>(
    `with c as (select id from categories where slug = $1 and edition_id = (select id from editions where slug = 'nogomet')),
          t as (select sum(prior_weight + hits)::numeric s from answers where category_id = (select id from c) and status = 'approved')
     select a.id::text, a.display, a.hits::text, a.prior_weight as prior,
            km_for_share((a.prior_weight + a.hits) / t.s) as km,
            round(100 * (a.prior_weight + a.hits) / t.s, 1)::text as percent
       from answers a, t where a.category_id = (select id from c) and a.status = 'approved'
      order by a.prior_weight + a.hits desc, a.display`,
    [slug],
  );
  return NextResponse.json({ answers: rows.map((r) => ({ ...r, hits: Number(r.hits), percent: Number(r.percent) })) });
}

// Ručno premještanje odgovora među razinama bodova (20–300). Tijelo: { category, assign: { [answerId]: km } }.
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const slug = typeof body.category === "string" ? body.category : "";
  const assign = body.assign && typeof body.assign === "object" ? (body.assign as Record<string, number>) : null;
  if (!slug || !assign) return NextResponse.json({ error: "neispravan zahtjev" }, { status: 400 });
  const rows = await q<{ id: string; hits: string }>(
    `select a.id::text, a.hits::text from answers a join categories c on c.id = a.category_id
      where c.slug = $1 and c.edition_id = (select id from editions where slug = 'nogomet') and a.status = 'approved'`,
    [slug],
  );
  if (!rows.length) return NextResponse.json({ error: "kategorija nema odgovora" }, { status: 404 });
  const tiers: Record<string, number> = {};
  for (const r of rows) {
    const km = Number(assign[r.id]);
    if (!TIERS.includes(km)) return NextResponse.json({ error: "svaki odgovor mora imati razinu 20–300" }, { status: 400 });
    tiers[r.id] = km;
  }
  const w = tierWeights(tiers);
  if (!w) return NextResponse.json({ error: "ovu raspodjelu nije moguće izraziti bodovima (npr. previše odgovora na najvišim razinama ili nijedan na 20)" }, { status: 400 });
  for (const r of rows) await q("update answers set prior_weight = $2 where id = $1", [r.id, Math.max(1, w[r.id] - Number(r.hits))]);
  return NextResponse.json({ ok: true });
}
