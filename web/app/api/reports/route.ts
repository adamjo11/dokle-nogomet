import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

type Row = { id: string; text: string; category: string; status: "pending" | "approved" | "rejected"; reason: string | null; merged_to: string | null; date: string; unseen: boolean };

// GET: moje prijave odgovora (zadnjih 40) + koliko je novih odluka. POST {seen:true}: označi odluke kao viđene.
export async function GET() {
  try {
    const me = await getUser(false);
    if (!me) return NextResponse.json({ items: [], unseen: 0 });
    const items = await q<Row>(
      `select r.id::text, r.text, c.name as category, r.status, r.reason, r.merged_to,
              to_char(r.created_at at time zone 'Europe/Zagreb', 'DD.MM.YYYY.') as date,
              (r.status <> 'pending' and r.seen_at is null) as unseen
         from answer_reports r join categories c on c.id = r.category_id
        where r.user_id = $1 order by r.created_at desc limit 40`, [me.id]);
    return NextResponse.json({ items, unseen: items.filter((i) => i.unseen).length });
  } catch (e) {
    console.error("reports:", e instanceof Error ? e.message : e);
    return NextResponse.json({ items: [], unseen: 0 });
  }
}

export async function POST(req: Request) {
  const me = await getUser(false);
  if (!me) return NextResponse.json({ ok: true });
  const b = (await req.json().catch(() => ({}))) as { seen?: boolean };
  if (b.seen === true) await q("update answer_reports set seen_at = now() where user_id = $1 and status <> 'pending' and seen_at is null", [me.id]);
  return NextResponse.json({ ok: true });
}
