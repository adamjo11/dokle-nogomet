import { q } from "./db";

export const MAX_GUESSES = 6;

type PlayerRow = { id: number; name: string; country: string; position: string; born: number; clubs: string[] };
type PlayRow = { player_id: number; guesses: number[]; finished: boolean; won: boolean; round: number };

export type GuessView = {
  name: string; country: string; position: string; born: number;
  countryOk: boolean; positionOk: boolean; bornDir: "=" | "up" | "down"; shared: number; correct: boolean;
};
export type CareerState = {
  date: string;
  maxGuesses: number;
  clubs: (string | null)[]; // null = još skriveno
  guesses: GuessView[];
  finished: boolean;
  won: boolean;
  answer: { name: string; country: string; position: string; born: number } | null;
  streak: number;
  round: number;
  stats: { players: number; solved: number };
};

// date: arhivski datum (round 1, ne ulazi u bodovanje) ili null za današnju igru (round 0)
async function ensurePlay(userId: string, date: string | null): Promise<PlayRow & { date: string }> {
  const sel = "select player_id, guesses, finished, won, round, play_date::text as date from career_plays where user_id = $1 and play_date = coalesce($2::date, today_hr()) and round = $3 limit 1";
  const args = [userId, date, date ? 1 : 0];
  const [hit] = await q<PlayRow & { date: string }>(sel, args);
  if (hit) return hit;
  await q(`insert into career_plays(user_id, play_date, player_id, round) values ($1, coalesce($2::date, today_hr()), career_player_of(coalesce($2::date, today_hr())), $3) on conflict do nothing`, args);
  return (await q<PlayRow & { date: string }>(sel, args))[0];
}

async function streakOf(userId: string, today: string): Promise<number> {
  const r = await q<{ d: string }>(
    "select play_date::text as d from career_plays where user_id = $1 and won and round = 0 order by play_date desc limit 400",
    [userId],
  );
  let cur = new Date(today + "T00:00:00Z").getTime();
  let n = 0;
  const days = new Set(r.map((x) => x.d));
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  if (!days.has(iso(cur))) cur -= 86400000; // danas još nije riješeno: serija se računa do jučer
  while (days.has(iso(cur))) { n++; cur -= 86400000; }
  return n;
}

function compare(g: PlayerRow, t: PlayerRow): GuessView {
  const tc = new Set(t.clubs);
  const shared = new Set(g.clubs.filter((c) => tc.has(c))).size;
  return {
    name: g.name, country: g.country, position: g.position, born: g.born,
    countryOk: g.country === t.country, positionOk: g.position === t.position,
    bornDir: g.born === t.born ? "=" : g.born < t.born ? "up" : "down", // "up": traženi je rođen kasnije
    shared, correct: g.id === t.id,
  };
}

export async function buildState(userId: string, date: string | null = null): Promise<CareerState> {
  const play = await ensurePlay(userId, date);
  const [[target], gs, [stats], streak] = await Promise.all([
    q<PlayerRow>("select id, name, country, position, born, clubs from players where id = $1", [play.player_id]),
    play.guesses.length
      ? q<PlayerRow>("select id, name, country, position, born, clubs from players where id = any($1::int[])", [play.guesses])
      : Promise.resolve([] as PlayerRow[]),
    date ? Promise.resolve([{ players: "0", solved: "0" }]) : q<{ players: string; solved: string }>(`select count(*) as players, count(*) filter (where won) as solved from career_plays where play_date = today_hr() and round = 0 and finished`),
    date ? Promise.resolve(0) : streakOf(userId, play.date),
  ]);
  const byId = new Map(gs.map((g) => [g.id, g]));
  const guesses = play.guesses.map((id) => compare(byId.get(id)!, target));
  const wrong = guesses.filter((g) => !g.correct).length;
  const shown = play.finished ? target.clubs.length : Math.min(target.clubs.length, 2 + wrong);
  const clubs = target.clubs.map((c, i) => (i < shown ? c : null));
  return {
    date: play.date,
    maxGuesses: MAX_GUESSES,
    clubs,
    guesses,
    finished: play.finished,
    won: play.won,
    answer: play.finished ? { name: target.name, country: target.country, position: target.position, born: target.born } : null,
    streak,
    round: play.round,
    stats: { players: Number(stats.players), solved: Number(stats.solved) },
  };
}

export async function submitGuess(userId: string, playerId: number, date: string | null = null): Promise<"ok" | "finished" | "duplicate" | "unknown"> {
  const play = await ensurePlay(userId, date);
  if (play.finished) return "finished";
  if (play.guesses.includes(playerId)) return "duplicate";
  const ex = await q("select 1 from players where id = $1", [playerId]);
  if (!ex.length) return "unknown";
  const won = playerId === play.player_id;
  const finished = won || play.guesses.length + 1 >= MAX_GUESSES;
  // uvjet finished=false čuva od utrke dvaju paralelnih zahtjeva
  await q(
    `update career_plays set guesses = guesses || $2::int, finished = $3, won = $4,
            finished_at = case when $3 then now() end
      where user_id = $1 and play_date = coalesce($7::date, today_hr()) and round = $6 and not finished and cardinality(guesses) = $5`,
    [userId, playerId, finished, won, play.guesses.length, play.round, date],
  );
  return "ok";
}

export async function searchPlayers(term: string): Promise<{ id: number; name: string; country: string }[]> {
  return q(
    `select id, name, country from players, lateral (select norm_text($1) as t) s
      where s.t <> '' and active and (norm like s.t || '%' or norm like '% ' || s.t || '%' or exists (select 1 from unnest(aliases) a where a like s.t || '%'))
      order by (norm like s.t || '%') desc, name limit 8`,
    [term.slice(0, 40)],
  );
}

