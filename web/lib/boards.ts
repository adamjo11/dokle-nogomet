import { q } from "./db";

export type Game = "karijera" | "igrac" | "bingo" | "kviz_pl" | "kviz_hnl" | "kviz_bl" | "kviz_la" | "kviz_sa" | "kviz_cl";
const QUIZ_PTS = "(select count(*)::int from unnest(p.answers) with ordinality as a(ans, i) join quiz_questions z on z.id = p.qids[a.i] where z.correct = a.ans)";
const quiz = (l: string) => ({ t: "quiz_plays", pts: QUIZ_PTS, tie: "p.total_ms", unit: "tocnih", w: ` and p.league = '${l}'` });
const WIN = "case when p.won then 7 - cardinality(p.guesses) else 0 end"; // 6 bodova za 1. pokušaj ... 1 bod za 6.
const CFG: Record<Game, { t: string; pts: string; tie: string; unit: string; w?: string }> = {
  kviz_pl: quiz("pl"), kviz_hnl: quiz("hnl"), kviz_bl: quiz("bl"), kviz_la: quiz("la"), kviz_sa: quiz("sa"), kviz_cl: quiz("cl"),
  karijera: { t: "career_plays", pts: WIN, tie: "cardinality(p.guesses)", unit: "bod." },
  igrac: { t: "clue_plays", pts: WIN, tie: "cardinality(p.guesses)", unit: "bod." },
  bingo: { t: "bingo_plays", pts: "p.score", tie: "coalesce(extract(epoch from p.last_at - p.started_at), 999)", unit: "polja" },
};
export const isGame = (g: string): g is Game => g in CFG;

export type Row = { place: number; name: string; pts: number; me: boolean };
export type Board = { unit: string; today: { top: Row[]; players: number; mine: Row | null }; week: { top: Row[]; mine: Row | null } };

export async function board(game: Game, userId: string): Promise<Board> {
  const c = CFG[game];
  const base = `
    with d as (
      select p.user_id, case when u.avatar is null then u.display_name else u.avatar || ' ' || u.display_name end as display_name, p.play_date, ${c.pts} as pts, ${c.tie} as tie, coalesce(p.finished_at, p.created_at) as fin
        from ${c.t} p join users u on u.id = p.user_id
       where p.finished and p.round = 0 and p.play_date > today_hr() - 7${c.w ?? ""})`;
  const todayRows = await q<{ place: string; user_id: string; display_name: string; pts: number }>(
    `${base}
     select * from (
       select row_number() over (order by pts desc, tie asc, fin asc, user_id) as place, user_id, display_name, pts
         from d where play_date = today_hr()) x
      where place <= 10 or user_id = $1 order by place`, [userId]);
  const [cnt] = await q<{ n: string }>(`${base} select count(*) as n from d where play_date = today_hr()`);
  const weekRows = await q<{ place: string; user_id: string; display_name: string; pts: number }>(
    `${base}
     select * from (
       select row_number() over (order by pts desc, user_id) as place, user_id, display_name, pts
         from (select user_id, max(display_name) as display_name, sum(pts)::int as pts from d group by user_id) w) x
      where place <= 10 or user_id = $1 order by place`, [userId]);
  const map = (rows: typeof todayRows): { top: Row[]; mine: Row | null } => {
    const all = rows.map((r) => ({ place: Number(r.place), name: r.display_name, pts: Number(r.pts), me: r.user_id === userId }));
    return { top: all.filter((r) => r.place <= 10), mine: all.find((r) => r.me) ?? null };
  };
  return { unit: c.unit, today: { ...map(todayRows), players: Number(cnt.n) }, week: map(weekRows) };
}
