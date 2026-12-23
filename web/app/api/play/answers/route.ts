import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { getUser } from "@/lib/session";
import { editionExists, DEFAULT_EDITION } from "@/lib/game";
import { pointsForPlay } from "@/lib/points";
import { limited } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

// Popis odgovora i bodova za današnje kategorije — tek nakon završene današnje partije.
export async function GET(req: Request) {
  const me = await getUser(false);
  if (!me) return NextResponse.json({ error: "nema korisnika" }, { status: 401 });
  if (limited("pts:" + me.id, 30, 60_000)) return NextResponse.json({ error: "previše zahtjeva" }, { status: 429 });
  const edition = new URL(req.url).searchParams.get("edition") ?? DEFAULT_EDITION;
  if (!(await editionExists(edition))) return NextResponse.json({ error: "nepoznata edicija" }, { status: 404 });
  const [pl] = await q<{ id: string }>(
    `select id from current_play($1, $2) where id is not null and finished_at is not null`,
    [me.id, edition],
  );
  if (!pl) return NextResponse.json({ error: "završi današnju partiju da vidiš odgovore" }, { status: 403 });
  const misses = await q<{ pos: number; norm: string; text: string; reported: boolean }>(
    "select pos, norm, raw as text, reported from play_misses where play_id = $1 order by pos, norm", [pl.id]);
  return NextResponse.json({ categories: await pointsForPlay(pl.id, edition), misses });
}
