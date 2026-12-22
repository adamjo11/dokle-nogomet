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

async function ensurePlay(userId: string): Promise<PlayRow & { date: string }> {
  const sel = "select player_id, guesses, finished, won, round, play_date::text as date from career_plays where user_id = $1 and play_date = today_hr() order by round desc limit 1";
  const [hit] = await q<PlayRow & { date: string }>(sel, [userId]);
  if (hit) return hit;
  await q(`insert into career_plays(user_id, play_date, player_id) values ($1, today_hr(), career_player_of(today_hr())) on conflict do nothing`, [userId]);
  return (await q<PlayRow & { date: string }>(sel, [userId]))[0];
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

export async function buildState(userId: string): Promise<CareerState> {
  const play = await ensurePlay(userId);
  const [[target], gs, [stats], streak] = await Promise.all([
    q<PlayerRow>("select id, name, country, position, born, clubs from players where id = $1", [play.player_id]),
    play.guesses.length
      ? q<PlayerRow>("select id, name, country, position, born, clubs from players where id = any($1::int[])", [play.guesses])
      : Promise.resolve([] as PlayerRow[]),
    q<{ players: string; solved: string }>(`select count(*) as players, count(*) filter (where won) as solved from career_plays where play_date = today_hr() and round = 0 and finished`),
    streakOf(userId, play.date),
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

export async function submitGuess(userId: string, playerId: number): Promise<"ok" | "finished" | "duplicate" | "unknown"> {
  const play = await ensurePlay(userId);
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
      where user_id = $1 and play_date = today_hr() and round = $6 and not finished and cardinality(guesses) = $5`,
    [userId, playerId, finished, won, play.guesses.length, play.round],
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

// Dodatna (probna) runda sa slucajnim igracem; ne ulazi u ljestvice ni serije.
export async function newCareerRound(userId: string): Promise<void> {
  await ensurePlay(userId);
  await q(
    `insert into career_plays(user_id, play_date, round, player_id)
     select $1, today_hr(), coalesce(max(round), 0) + 1, (select id from players where active order by random() limit 1)
       from career_plays where user_id = $1 and play_date = today_hr()`,
    [userId],
  );
}
