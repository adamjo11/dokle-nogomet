import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { destroySession, getUser } from "@/lib/session";
import { limited } from "@/lib/ratelimit";

// Trajno briše račun trenutnog korisnika (gosta ili prijavljenog). Tijelo mora potvrditi: {"confirm": true}.
export async function POST(req: Request) {
  const me = await getUser(false);
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("del:" + me.id, 3, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  if (body.confirm !== true) return NextResponse.json({ error: "potrebna potvrda" }, { status: 400 });

  const c = await pool.connect();
  try {
    await c.query("begin");
    // lige koje je osnovao: ako imaju druge članove, vlasništvo preuzima najstariji član; inače nestaju s vlasnikom
    await c.query(
      `update leagues l set owner_id = (
           select m.user_id from league_members m
            where m.league_id = l.id and m.user_id <> $1 order by m.joined_at limit 1)
        where l.owner_id = $1
          and exists (select 1 from league_members m where m.league_id = l.id and m.user_id <> $1)`,
      [me.id],
    );
    await c.query("delete from users where id = $1", [me.id]); // sesije, partije, odgovori, članstva: ON DELETE CASCADE
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => {});
    console.error("delete account:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "brisanje nije uspjelo" }, { status: 500 });
  } finally {
    c.release();
  }
  await destroySession();
  return NextResponse.json({ ok: true });
}
