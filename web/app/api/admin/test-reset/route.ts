import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { getUser } from "@/lib/session";
import { q } from "@/lib/db";

// Samo za admina: briše TVOJU današnju partiju Do finala (račun iz kojeg si trenutno prijavljen u igru) da je možeš ponovno odigrati i testirati.
export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const me = await getUser(false);
  if (!me) return NextResponse.json({ error: "u ovom pregledniku nisi igrao (nema korisnika)" }, { status: 404 });
  const rows = await q<{ id: string }>("delete from plays where user_id = $1 and game_date = today_hr() returning id", [me.id]);
  return NextResponse.json({ ok: true, deleted: rows.length });
}
