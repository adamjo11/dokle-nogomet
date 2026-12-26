import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { sendAll, sendEach, type Sub } from "@/lib/push";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MIN_STREAK = 3;

// Vercel cron zove ovu rutu u 15:00 i 19:00 UTC (16:00 i 20:00 po zimskom zagrebačkom vremenu).
// - od 16 h: podsjetnik "dnevne igre su spremne" (svi pretplaćeni, jednom dnevno)
// - od 20 h: podsjetnik za niz (samo oni s nizom od najmanje 3 dana koji danas još nisu završili Do finala)
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const fromVercel = (req.headers.get("user-agent") ?? "").startsWith("vercel-cron/");
  if (secret ? auth !== `Bearer ${secret}` && !fromVercel : !fromVercel) return NextResponse.json({ error: "zabranjeno" }, { status: 401 });

  const [t] = await q<{ day: string; hour: number }>("select today_hr()::text as day, extract(hour from now() at time zone 'Europe/Zagreb')::int as hour");
  const { day, hour } = t;
  const kind = hour >= 20 ? "streak" : hour >= 16 ? "daily" : null;
  if (!kind) return NextResponse.json({ skipped: "još nije 16:00", hour });

  // jednom dnevno po vrsti: red se rezervira prije slanja
  const claim = await q("insert into push_log(kind, day) values ($1, $2) on conflict do nothing returning day", [kind, day]);
  if (!claim[0]) return NextResponse.json({ skipped: "već poslano danas", kind, day });

  if (kind === "daily") {
    const subs = await q<Sub>("select endpoint, p256dh, auth from push_subs");
    const r = await sendAll(subs, { title: "Do finala ⚽", body: "Dnevne igre su spremne! Odigraj ih prije ponoći.", url: "/?utm_source=push" });
    await q("update push_log set sent = $3, failed = $4, at = now() where kind = $1 and day = $2", [kind, day, r.sent, r.failed]);
    return NextResponse.json({ kind, day, subs: subs.length, ...r });
  }

  const rows = await q<Sub & { n: number }>(
    `select s.endpoint, s.p256dh, s.auth, user_streak(s.user_id, 'nogomet') as n
       from push_subs s
      where not exists (select 1 from plays p join editions e on e.id = p.edition_id
                         where p.user_id = s.user_id and e.slug = 'nogomet' and p.game_date = today_hr() and p.finished_at is not null)`);
  const items = rows.filter((x) => x.n >= MIN_STREAK).map((x) => ({
    sub: x,
    payload: { title: `🔥 Niz od ${x.n} dana`, body: "Odigraj Do finala prije ponoći da ga sačuvaš!", url: "/finale?utm_source=push" },
  }));
  const r = await sendEach(items);
  await q("update push_log set sent = $3, failed = $4, at = now() where kind = $1 and day = $2", [kind, day, r.sent, r.failed]);
  return NextResponse.json({ kind, day, candidates: rows.length, targeted: items.length, ...r });
}
