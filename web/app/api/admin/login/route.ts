import { NextResponse } from "next/server";
import { adminConfigured, checkToken, setAdminCookie } from "@/lib/admin";
import { limited } from "@/lib/ratelimit";

export async function POST(req: Request) {
  if (!adminConfigured()) return NextResponse.json({ error: "admin nije uključen (nedostaje ADMIN_TOKEN)" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "?";
  if (limited("adminlogin:" + ip, 5, 60_000)) return NextResponse.json({ error: "previše pokušaja, pričekaj minutu" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const token = typeof body.token === "string" ? body.token : "";
  if (!checkToken(token)) return NextResponse.json({ error: "pogrešna lozinka" }, { status: 401 });
  await setAdminCookie();
  return NextResponse.json({ ok: true });
}
