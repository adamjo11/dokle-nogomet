import { q } from "./db";
import { quizStatus } from "./quiz";

export type GameStatus = { state: "new" | "playing" | "done"; k: string; v?: Record<string, number> };
export type Hub = { finale: GameStatus; karijera: GameStatus; igrac: GameStatus; bingo: GameStatus; kviz: GameStatus; doneCount: number };

const NEW: GameStatus = { state: "new", k: "hub.s.new" };

export async function hubStatus(userId: string | null): Promise<Hub> {
  if (!userId) return { finale: NEW, karijera: NEW, igrac: NEW, bingo: NEW, kviz: NEW, doneCount: 0 };
  const [f] = await q<{ fin: boolean; km: number; goal: number; pos: number }>(
    `select p.finished_at is not null as fin, p.total_km as km, e.goal_km as goal, p.current_pos as pos
       from plays p join editions e on e.id = p.edition_id
      where p.user_id = $1 and e.slug = 'nogomet' and p.game_date = today_hr()`, [userId]);
  const clue = async (t: "career_plays" | "clue_plays") => {
    const [r] = await q<{ finished: boolean; won: boolean; n: number }>(
      `select finished, won, cardinality(guesses) as n from ${t} where user_id = $1 and play_date = today_hr() and round = 0`, [userId]);
    if (!r) return NEW;
    if (!r.finished) return { state: "playing" as const, k: "hub.s.cluePlaying", v: { n: r.n } };
    return r.won ? { state: "done" as const, k: "hub.s.clueWon", v: { n: r.n } } : { state: "done" as const, k: "hub.s.clueLost" };
  };
  const [b] = await q<{ finished: boolean; filled: number; started: boolean }>(
    `select finished, score as filled, started_at is not null as started from bingo_plays where user_id = $1 and play_date = today_hr() and round = 0`, [userId]);
  const finale: GameStatus = !f ? NEW : f.fin
    ? { state: "done", k: "hub.s.finaleDone", v: { a: Math.min(f.km, f.goal), b: f.goal } }
    : { state: "playing", k: "hub.s.finalePlaying", v: { n: f.pos } };
  const bingo: GameStatus = !b || !b.started ? NEW : b.finished ? { state: "done", k: "hub.s.bingoDone", v: { n: b.filled } } : { state: "playing", k: "hub.s.bingoPlaying", v: { n: b.filled } };
  const karijera = await clue("career_plays"), igrac = await clue("clue_plays");
  const qs = await quizStatus(userId);
  const qDone = qs.filter((x) => x.state === "done").length, qPlay = qs.filter((x) => x.state === "playing").length;
  const kviz: GameStatus = qDone === 0 && qPlay === 0 ? NEW : { state: qDone > 0 ? "done" : "playing", k: "hub.s.kviz", v: { n: qDone, m: qs.length } };
  const doneCount = [finale, karijera, igrac, bingo, kviz].filter((g) => g.state === "done").length;
  return { finale, karijera, igrac, bingo, kviz, doneCount };
}
