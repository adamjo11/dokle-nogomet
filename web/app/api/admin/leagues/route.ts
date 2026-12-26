import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

// Popis svih liga (samo za čitanje): naziv, kod, vlasnik, članovi. Bez e-mail adresa.
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const items = await q<{ id: string; code: string; name: string; owner: string; owner_google: boolean; created: string; members: number; names: string[] }>(
    `select l.id, l.code, l.name, o.display_name as owner, o.google_sub is not null as owner_google,
            to_char(l.created_at at time zone 'Europe/Zagreb', 'YYYY-MM-DD HH24:MI') as created,
            count(m.user_id)::int as members,
            coalesce(array_agg(u.display_name order by m.joined_at) filter (where u.id is not null), '{}') as names
       from leagues l
       join users o on o.id = l.owner_id
       left join league_members m on m.league_id = l.id
       left join users u on u.id = m.user_id
      group by l.id, o.display_name, o.google_sub
      order by l.created_at desc
      limit 500`);
  const [t] = await q<{ n: number }>("select count(*)::int n from leagues");
  return NextResponse.json({ total: t.n, items });
}
