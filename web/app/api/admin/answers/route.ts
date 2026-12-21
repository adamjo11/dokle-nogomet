import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

// Svi odobreni odgovori s trenutnim bodovima (koracima) po kategoriji.
export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const slug = new URL(req.url).searchParams.get("category");
  const cats = await q<{ slug: string; name: string; n: number }>(
    `select c.slug, c.name, (select count(*)::int from answers a where a.category_id = c.id and a.status = 'approved') as n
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
