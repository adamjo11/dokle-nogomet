import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { sendAll, type Sub } from "@/lib/push";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Dnevni podsjetnik u 16:00 (Europe/Zagreb). Vercel cron zove ovu rutu u 14:00 i 15:00 UTC (zimi/ljeti);
// ruta šalje samo kad je u Zagrebu već 16 h ili više i samo jednom po danu.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const fromVercel = (req.headers.get("user-agent") ?? "").startsWith("vercel-cron/");
  if (secret ? auth !== `Bearer ${secret}` && !fromVercel : !fromVercel) return NextResponse.json({ error: "zabranjeno" }, { status: 401 });

  const t = await q<{ day: string; hour: number }>("select today_hr()::text as day, extract(hour from now() at time zone 'Europe/Zagreb')::int as hour");
  const { day, hour } = t[0];
  if (hour < 16) return NextResponse.json({ skipped: "još nije 16:00", hour });

  // jednom dnevno: red se rezervira prije slanja
  const claim = await q("insert into push_log(kind, day) values ('daily', $1) on conflict do nothing returning day", [day]);
  if (!claim[0]) return NextResponse.json({ skipped: "već poslano danas", day });

  const subs = await q<Sub>("select endpoint, p256dh, auth from push_subs");
  const r = await sendAll(subs, {
    title: "Do finala ⚽",
    body: "Dnevne igre su spremne! Odigraj ih prije ponoći.",
    url: "/?utm_source=push",
  });
  await q("update push_log set sent = $2, failed = $3, at = now() where kind = 'daily' and day = $1", [day, r.sent, r.failed]);
  return NextResponse.json({ day, subs: subs.length, ...r });
}
