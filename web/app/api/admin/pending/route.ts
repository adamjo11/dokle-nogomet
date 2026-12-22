import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

type Row = { id: string; display: string; hits: string; category_id: number; category: string; edition: string; suggested_km: number | null; suggested_note: string | null };

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const rows = await q<Row>(
    `select a.id, a.display, a.hits, a.category_id, c.name as category, e.slug as edition, a.suggested_km, a.suggested_note
       from answers a join categories c on c.id = a.category_id join editions e on e.id = c.edition_id
      where a.status = 'pending' order by a.hits desc, a.created_at limit 100`,
  );
  const items = [];
  for (const r of rows) {
    // najsličniji odobreni odgovori u istoj kategoriji: kandidati za spajanje (tipfeleri, varijante imena)
    const sim = await q<{ id: string; display: string }>(
      `select id, display from answers
        where category_id = $1 and status = 'approved'
        order by levenshtein(left(norm, 40), left((select norm from answers where id = $2), 40)), prior_weight + hits desc
        limit 3`,
      [r.category_id, r.id],
    );
    // po jedan primjer odobrenog odgovora za svaku razinu bodova (pomoć pri procjeni)
    const ex = await q<{ km: number; display: string }>(
      `select distinct on (km) km, display from (
         select a.display, km_for_share((a.prior_weight + a.hits) / t.s) as km, a.prior_weight + a.hits as w
           from answers a, (select sum(prior_weight + hits)::numeric s from answers where category_id = $1 and status = 'approved') t
          where a.category_id = $1 and a.status = 'approved') x
        order by km, w desc`,
      [r.category_id],
    );
    items.push({ id: r.id, display: r.display, hits: Number(r.hits), category: r.category, edition: r.edition, similar: sim, suggested: r.suggested_km, note: r.suggested_note, examples: ex });
  }
  const [stats] = await q<{ users: string; plays: string; finished: string; pending: string }>(
    `select (select count(*) from users) as users, (select count(*) from plays) as plays,
            (select count(*) from plays where finished_at is not null) as finished,
            (select count(*) from answers where status = 'pending') as pending`,
  );
  return NextResponse.json({ items, stats: { users: Number(stats.users), plays: Number(stats.plays), finished: Number(stats.finished), pending: Number(stats.pending) } });
}
