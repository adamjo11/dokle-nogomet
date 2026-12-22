import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import { isLeague, LEAGUES, PER_DAY } from "@/lib/quiz";
import { parseQuiz, shuffleQ } from "@/lib/quizparse";

export const dynamic = "force-dynamic";

const todayHr = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());

// GET: sažetak po ligama i popis pitanja. POST {league,text,date?,preview?}: dodaj. DELETE {id}: ukloni (deaktivira).
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const summary = await q<{ league: string; pool: number; upcoming: number }>(
    `select league, count(*) filter (where play_date is null or play_date <= today_hr())::int as pool,
            count(*) filter (where play_date > today_hr())::int as upcoming
       from quiz_questions where active group by league`);
  const items = await q<{ id: number; league: string; question: string; options: string[]; correct: number; date: string | null }>(
    `select id, league, question, options, correct::int as correct, to_char(play_date,'YYYY-MM-DD') as date
       from quiz_questions where active order by play_date desc nulls last, id desc limit 150`);
  return NextResponse.json({ leagues: LEAGUES, summary, items });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { league?: string; text?: string; date?: string; preview?: boolean };
  if (!isLeague(b.league)) return NextResponse.json({ error: "Odaberi ligu." }, { status: 400 });
  const date = b.date ? String(b.date) : "";
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayHr())) return NextResponse.json({ error: "Datum ne smije biti u prošlosti." }, { status: 400 });
  const { items, errors } = parseQuiz(String(b.text ?? ""));
  if (errors.length) return NextResponse.json({ error: errors.slice(0, 6).join(" "), items }, { status: 400 });
  if (b.preview) return NextResponse.json({ items, count: items.length });
  if (date) {
    const [c] = await q<{ n: number }>("select count(*)::int as n from quiz_questions where league = $1 and play_date = $2 and active", [b.league, date]);
    if ((c?.n ?? 0) + items.length > PER_DAY) return NextResponse.json({ error: `Za taj dan već ima ${c?.n ?? 0} pitanja, a najviše ih je ${PER_DAY}.` }, { status: 400 });
  }
  for (const it of items) {
    const s = shuffleQ(it);
    await q("insert into quiz_questions (league, question, options, correct, explanation, play_date) values ($1,$2,$3,$4,$5,$6)",
      [b.league, s.question, s.options, s.correct, s.explanation, date || null]);
  }
  return NextResponse.json({ saved: items.length, scheduled: date || null });
}

export async function DELETE(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "nije dopušteno" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { id?: number };
  if (!Number.isInteger(b.id)) return NextResponse.json({ error: "neispravan zahtjev" }, { status: 400 });
  await q("update quiz_questions set active = false where id = $1", [b.id]);
  return NextResponse.json({ ok: true });
}
