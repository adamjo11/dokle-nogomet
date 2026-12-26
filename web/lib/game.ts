import { q } from "./db";

export const DEFAULT_EDITION = "nogomet";
export const PREP_S = 5; // sekunde za čitanje pitanja prije nego kreće sat

export async function editionExists(slug: string): Promise<boolean> {
  return (await q("select 1 from editions where slug = $1", [slug])).length > 0;
}

export type State = {
  playId: string;
  pos: number;
  total: number;
  category: string | null;
  secondsLeft: number;
  finished: boolean;
  waiting: boolean;
  totalKm: number;
  goalKm: number;
  secondsPerQ: number;
  streak: number;
  log: { pos: number; category: string; input: string | null; status: string; km: number; answer: string | null }[];
};

export async function startOrGet(userId: string, edition: string, date: string | null = null): Promise<State> {
  const [pl] = await q<{ id: string }>("select id from start_play_for($1, $2, $3::date)", [userId, edition, date]);
  // tek započeta partija: prvo pitanje također dobiva vrijeme za čitanje
  await q(
    `update plays set question_started_at = now() + make_interval(secs => $2)
      where id = $1 and finished_at is null and not waiting
        and question_started_at <= now() and question_started_at > now() - interval '3 seconds'
        and not exists (select 1 from play_answers where play_id = plays.id)`,
    [pl.id, PREP_S],
  );
  return stateFor(pl.id, userId, edition);
}

export async function stateFor(playId: string, userId: string, edition: string): Promise<State> {
  const [cur] = await q<{ pos: number; category: string | null; seconds_left: number; finished: boolean; total_km: number }>(
    "select * from current_question($1)",
    [playId],
  );
  const [ed] = await q<{ goal_km: number; seconds_per_q: number; questions_per_day: number }>(
    "select goal_km, seconds_per_q, questions_per_day from editions where slug = $1",
    [edition],
  );
  const [st] = await q<{ s: number }>("select user_streak($1, $2) as s", [userId, edition]);
  const [wt] = await q<{ waiting: boolean }>("select waiting from plays where id = $1", [playId]);
  const waiting = !cur.finished && !!wt?.waiting;
  const log = await q<{ pos: number; category: string; input: string | null; status: string; km: number; answer: string | null }>(
    `select pa.pos, c.name as category, pa.raw_input as input, pa.status, pa.km, a.display as answer
       from play_answers pa
       join categories c on c.id = pa.category_id
       left join answers a on a.id = pa.answer_id
      where pa.play_id = $1 order by pa.pos`,
    [playId],
  );
  return {
    playId,
    pos: cur.pos,
    total: ed.questions_per_day,
    category: cur.finished || waiting ? null : cur.category, // iduće pitanje se otkriva tek na gumb
    secondsLeft: waiting ? ed.seconds_per_q : cur.seconds_left,
    finished: cur.finished,
    waiting,
    totalKm: cur.total_km,
    goalKm: ed.goal_km,
    secondsPerQ: ed.seconds_per_q,
    streak: st.s,
    log,
  };
}

// Pregled bez pokretanja: postoji li već današnja partija (sat se ne pokreće).
export async function peekPlay(userId: string, edition: string, date: string | null = null): Promise<{ state: State | null; info: { total: number; secondsPerQ: number; goalKm: number } }> {
  const [ed] = await q<{ goal_km: number; seconds_per_q: number; questions_per_day: number }>(
    "select goal_km, seconds_per_q, questions_per_day from editions where slug = $1", [edition]);
  const [pl] = await q<{ id: string | null }>("select id from play_for($1, $2, $3::date)", [userId, edition, date]);
  const info = { total: ed.questions_per_day, secondsPerQ: ed.seconds_per_q, goalKm: ed.goal_km };
  return { state: pl?.id ? await stateFor(pl.id, userId, edition) : null, info };
}
