import { q } from "./db";

export const LEAGUES = ["pl", "hnl", "bl", "la", "sa", "cl"] as const;
export type League = (typeof LEAGUES)[number];
export const isLeague = (l: unknown): l is League => typeof l === "string" && (LEAGUES as readonly string[]).includes(l);
export const SECS = 30, PER_DAY = 6, GRACE_S = 3; // GRACE_S: vrijeme za prikaz rezultata prije sljedećeg pitanja

type Q = { id: number; question: string; options: string[]; correct: number; explanation: string | null };
export type QuizLog = { q: string; options: string[]; correct: number; mine: number; explanation: string | null };
export type QuizState = {
  league: League; total: number; pos: number; secondsPerQ: number; left: number; finished: boolean;
  correct: number; totalMs: number; question: { q: string; options: string[] } | null; log: QuizLog[];
};
type Play = { qids: number[]; answers: number[]; total_ms: number; finished: boolean; left: number };

// date: arhivski datum (round 1, ne ulazi u bodovanje) ili null za današnji kviz (round 0)
async function getPlay(userId: string, league: League, date: string | null): Promise<Play | null> {
  const [p] = await q<Play>(
    `select qids, answers::int[] as answers, total_ms, finished,
            least($3::numeric, greatest(0, $3 - extract(epoch from now() - question_started_at)))::float as left
       from quiz_plays where user_id = $1 and league = $2 and play_date = coalesce($4::date, today_hr()) and round = $5`, [userId, league, SECS, date, date ? 1 : 0]);
  return p ?? null;
}

async function stateOf(p: Play, league: League): Promise<QuizState> {
  const qs = await q<Q>("select id, question, options, correct::int as correct, explanation from quiz_questions where id = any($1)", [p.qids]);
  const by = new Map(qs.map((x) => [x.id, x]));
  const log: QuizLog[] = p.answers.map((a, i) => {
    const z = by.get(p.qids[i])!;
    return { q: z.question, options: z.options, correct: z.correct, mine: a, explanation: z.explanation };
  });
  const cur = !p.finished ? by.get(p.qids[p.answers.length]) : undefined;
  return {
    league, total: p.qids.length, pos: p.answers.length, secondsPerQ: SECS, left: Math.round(p.left * 10) / 10, finished: p.finished,
    correct: log.filter((l) => l.mine === l.correct).length, totalMs: p.total_ms,
    question: cur ? { q: cur.question, options: cur.options } : null, log,
  };
}

export async function availableCount(league: League, date: string | null = null): Promise<number> {
  const [r] = await q<{ n: number }>(
    `select count(*)::int as n from quiz_questions where league = $1 and active and (play_date = coalesce($2::date, today_hr()) or play_date is null or play_date < coalesce($2::date, today_hr()))`, [league, date]);
  return Math.min(PER_DAY, r?.n ?? 0);
}

// Pregled bez pokretanja sata.
export async function peekQuiz(userId: string, league: League, date: string | null = null): Promise<{ state: QuizState | null; total: number }> {
  const p = await getPlay(userId, league, date);
  if (p) return { state: await stateOf(p, league), total: p.qids.length };
  return { state: null, total: await availableCount(league, date) };
}

export async function startQuiz(userId: string, league: League, date: string | null = null): Promise<QuizState | null> {
  const existing = await getPlay(userId, league, date);
  if (existing) return stateOf(existing, league);
  // prvo pitanja zakazana za danas, zatim nasumično iz fonda (nezakazana i prošla), stabilno po danu
  const ids = await q<{ id: number }>(
    `(select id from quiz_questions where league = $1 and active and play_date = coalesce($3::date, today_hr()) order by id limit $2)
     union all
     (select id from quiz_questions where league = $1 and active and (play_date is null or play_date < coalesce($3::date, today_hr()))
       order by md5(id::text || coalesce($3::date, today_hr())::text || $1) limit $2)`, [league, PER_DAY, date]);
  const qids = ids.map((r) => r.id).slice(0, PER_DAY);
  if (qids.length === 0) return null;
  await q(
    `insert into quiz_plays (user_id, league, play_date, qids, round) values ($1, $2, coalesce($4::date, today_hr()), $3, $5) on conflict do nothing`, [userId, league, qids, date, date ? 1 : 0]);
  const p = await getPlay(userId, league, date);
  return p ? stateOf(p, league) : null;
}

export async function answerQuiz(userId: string, league: League, pos: number, choice: number, date: string | null = null): Promise<{ state: QuizState | null; conflict: boolean }> {
  const c = Number.isInteger(choice) && choice >= 0 && choice <= 3 ? choice : -1;
  const rows = await q<{ x: number }>(
    `update quiz_plays set
        answers = answers || (case when now() - question_started_at > make_interval(secs => $5) then -1 else $4 end)::smallint,
        total_ms = total_ms + least(greatest(0, (extract(epoch from now() - question_started_at) * 1000)::int), $6),
        question_started_at = now() + make_interval(secs => $7),
        finished = (cardinality(answers) + 1 >= cardinality(qids)),
        finished_at = case when cardinality(answers) + 1 >= cardinality(qids) then now() end
      where user_id = $1 and league = $2 and play_date = coalesce($8::date, today_hr()) and round = $9 and not finished and cardinality(answers) = $3
      returning 1 as x`, [userId, league, pos, c, SECS + 2, SECS * 1000, GRACE_S, date, date ? 1 : 0]);
  const p = await getPlay(userId, league, date);
  return { state: p ? await stateOf(p, league) : null, conflict: rows.length === 0 };
}

export type QuizStatus = { league: League; ready: boolean; state: "new" | "playing" | "done"; correct: number; total: number; pos: number };
export async function quizStatus(userId: string | null, date: string | null = null): Promise<QuizStatus[]> {
  const cnt = await q<{ league: League; n: number }>(
    `select league, count(*)::int as n from quiz_questions where active and (play_date = coalesce($1::date, today_hr()) or play_date is null or play_date < coalesce($1::date, today_hr())) group by league`, [date]);
  const plays = userId ? await q<{ league: League; finished: boolean; total: number; pos: number; correct: number }>(
    `select p.league, p.finished, cardinality(p.qids) as total, cardinality(p.answers) as pos,
            (select count(*)::int from unnest(p.answers) with ordinality as a(ans, i) join quiz_questions z on z.id = p.qids[a.i] where z.correct = a.ans) as correct
       from quiz_plays p where p.user_id = $1 and p.play_date = coalesce($2::date, today_hr()) and p.round = $3`, [userId, date, date ? 1 : 0]) : [];
  return LEAGUES.map((l) => {
    const n = cnt.find((c) => c.league === l)?.n ?? 0, p = plays.find((x) => x.league === l);
    return { league: l, ready: n > 0 || !!p, state: !p ? "new" : p.finished ? "done" : "playing", correct: p?.correct ?? 0, total: p?.total ?? Math.min(PER_DAY, n), pos: p?.pos ?? 0 };
  });
}
