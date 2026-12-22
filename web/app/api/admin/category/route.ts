import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import { parseAnswers, slugify } from "@/lib/catparse";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MIN = 10, MAX = 600; // preporuka je 20; od 10 odgovora svih 7 razina bodova je zajamčeno

function todayHr(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());
}

// Pregled (preview) ili spremanje nove kategorije. Bodovi se računaju iz redoslijeda popisa.
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { name?: string; text?: string; person?: boolean; date?: string; preview?: boolean };
  const name = (b.name ?? "").trim().slice(0, 90);
  const slug = slugify(name);
  if (!slug) return NextResponse.json({ error: "Upiši naziv kategorije." }, { status: 400 });
  const { answers, warnings } = parseAnswers(String(b.text ?? ""), !!b.person);
  if (answers.length > MAX) return NextResponse.json({ error: `Najviše ${MAX} odgovora.` }, { status: 400 });
  const date = b.date?.trim() || "";
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= todayHr())) {
    return NextResponse.json({ error: "Datum mora biti u budućnosti (od sutra)." }, { status: 400 });
  }
  const tiers = new Set(answers.map((a) => a.points)).size;
  const exists = (await q("select 1 from categories where slug = $1 and edition_id = (select id from editions where slug='nogomet')", [slug])).length > 0;
  const info = { slug, exists, count: answers.length, tiers, active: answers.length >= MIN, warnings, answers: answers.map((a) => ({ display: a.display, points: a.points, percent: a.percent })) };
  if (b.preview) return NextResponse.json({ ok: true, preview: true, ...info });
  if (exists) return NextResponse.json({ error: "Kategorija s tim nazivom već postoji.", ...info }, { status: 409 });
  if (answers.length < 1) return NextResponse.json({ error: "Dodaj barem jedan odgovor.", ...info }, { status: 400 });
  if (date && answers.length < MIN) return NextResponse.json({ error: `Za zakazivanje treba barem ${MIN} odgovora.`, ...info }, { status: 400 });

  const payload = { edition: "nogomet", categories: [{ slug, name, answers: answers.map((a) => ({ display: a.display, aliases: a.aliases, weight: a.weight })) }] };
  try {
    await q("select sync_edition($1::jsonb)", [JSON.stringify(payload)]);
    await q(
      `update categories c set custom = true,
              active = (select count(*) from answers a where a.category_id = c.id and a.status = 'approved') >= ${MIN}
        where c.slug = $1 and c.edition_id = (select id from editions where slug = 'nogomet')`,
      [slug],
    );
    if (date) {
      await q(
        `insert into scheduled_categories(edition_id, game_date, category_id)
         select e.id, $2::date, c.id from categories c join editions e on e.id = c.edition_id where c.slug = $1 and e.slug = 'nogomet'
         on conflict do nothing`,
        [slug, date],
      );
    }
  } catch (e) {
    console.error("admin/category:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Spremanje nije uspjelo (je li pokrenuta migracija 021?)." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, saved: true, scheduled: date || null, ...info });
}
