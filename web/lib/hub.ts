import { q } from "./db";

export type GameStatus = { state: "new" | "playing" | "done"; text: string };
export type Hub = { finale: GameStatus; karijera: GameStatus; igrac: GameStatus; bingo: GameStatus; doneCount: number };

const NEW: GameStatus = { state: "new", text: "Još nisi igrao/la" };

export async function hubStatus(userId: string | null): Promise<Hub> {
  if (!userId) return { finale: NEW, karijera: NEW, igrac: NEW, bingo: NEW, doneCount: 0 };
  const [f] = await q<{ fin: boolean; km: number; goal: number; pos: number }>(
    `select p.finished_at is not null as fin, p.total_km as km, e.goal_km as goal, p.current_pos as pos
       from plays p join editions e on e.id = p.edition_id
      where p.user_id = $1 and e.slug = 'nogomet' and p.game_date = today_hr()`, [userId]);
  const clue = async (t: "career_plays" | "clue_plays") => {
    const [r] = await q<{ finished: boolean; won: boolean; n: number }>(
      `select finished, won, cardinality(guesses) as n from ${t} where user_id = $1 and play_date = today_hr() and round = 0`, [userId]);
    if (!r) return NEW;
    if (!r.finished) return { state: "playing" as const, text: `U tijeku, ${r.n}/6 pokušaja` };
    return { state: "done" as const, text: r.won ? `Pogođeno u ${r.n}. pokušaju` : "Nije pogođeno" };
  };
  const [b] = await q<{ finished: boolean; filled: number; mistakes: number }>(
    `select finished, cardinality(array_remove(cells, 0)) as filled, mistakes from bingo_plays where user_id = $1 and play_date = today_hr() and round = 0`, [userId]);
  const finale: GameStatus = !f ? NEW : f.fin
    ? { state: "done", text: `${Math.min(f.km, f.goal)}/${f.goal} koraka` }
    : { state: "playing", text: `U tijeku, pitanje ${f.pos}` };
  const bingo: GameStatus = !b ? NEW : b.finished ? { state: "done", text: `${b.filled}/9 polja` } : { state: "playing", text: `U tijeku, ${b.filled}/9 polja` };
  const karijera = await clue("career_plays"), igrac = await clue("clue_plays");
  const doneCount = [finale, karijera, igrac, bingo].filter((g) => g.state === "done").length;
  return { finale, karijera, igrac, bingo, doneCount };
}
