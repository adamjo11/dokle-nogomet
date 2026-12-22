import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import nogomet from "@/data/nogomet.json";
import players from "@/data/players.json";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Učitava kurirani popis odgovora iz repozitorija (web/data/nogomet.json) u bazu. Idempotentno.
export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  try {
    const [r] = await q<{ r: unknown }>("select sync_edition($1::jsonb) as r", [JSON.stringify(nogomet)]);
    // Kategorije s manje od 20 odgovora ne ulaze u igru (svaka kategorija mora imati svih 7 razina bodova)
    await q(
      `update categories c set active = (select count(*) from answers a where a.category_id = c.id and a.status = 'approved') >= 20
        where c.edition_id = (select id from editions where slug = 'nogomet')`,
    );
    let pl: unknown = null;
    try {
      pl = (await q<{ r: unknown }>("select sync_players($1::jsonb) as r", [JSON.stringify(players)]))[0].r;
    } catch (e) {
      console.error("admin/sync players:", e instanceof Error ? e.message : e);
      pl = { error: "igrači nisu učitani (migracija 009?)" };
    }
    return NextResponse.json({ ok: true, result: r.r, players: pl });
  } catch (e) {
    console.error("admin/sync:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "sinkronizacija nije uspjela (je li pokrenuta migracija 008?)" }, { status: 500 });
  }
}
