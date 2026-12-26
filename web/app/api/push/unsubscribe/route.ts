import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";

export async function POST(req: Request) {
  const me = await getUser(false);
  const b = await req.json().catch(() => ({}));
  const endpoint = typeof b?.endpoint === "string" ? b.endpoint : "";
  if (me && endpoint) await q("delete from push_subs where endpoint = $1 and user_id = $2", [endpoint, me.id]);
  return NextResponse.json({ ok: true });
}
