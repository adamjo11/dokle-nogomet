import { q } from "./db";

export const CLUE_MAX = 6;

type PlayerRow = { id: number; name: string; country: string; position: string; born: number; clubs: string[] };
type PlayRow = { player_id: number; guesses: number[]; finished: boolean; won: boolean; round: number };

export type Clue = { label: string; value: string };
export type ClueState = {
  date: string; maxGuesses: number;
  clues: (Clue | null)[]; // null = još zaključano
  guesses: { name: string; correct: boolean }[];
  finished: boolean; won: boolean;
  answer: { name: string; country: string; position: string; born: number; clubs: string[] } | null;
  streak: number; round: number; stats: { players: number; solved: number };
};

async function ensurePlay(userId: string, date: string | null): Promise<PlayRow & { date: string }> {
  const sel = "select player_id, guesses, finished, won, round, play_date::text as date from clue_plays where user_id = $1 and play_date = coalesce($2::date, today_hr()) and round = $3 limit 1";
  const args = [userId, date, date ? 1 : 0];
  const [hit] = await q<PlayRow & { date: string }>(sel, args);
  if (hit) return hit;
  await q(`insert into clue_plays(user_id, play_date, player_id, round) values ($1, coalesce($2::date, today_hr()), clue_player_of(coalesce($2::date, today_hr())), $3) on conflict do nothing`, args);
  return (await q<PlayRow & { date: string }>(sel, args))[0];
}

async function streakOf(userId: string, today: string): Promise<number> {
  const r = await q<{ d: string }>("select play_date::text as d from clue_plays where user_id = $1 and won and round = 0 order by play_date desc limit 400", [userId]);
  const days = new Set(r.map((x) => x.d));
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  let cur = new Date(today + "T00:00:00Z").getTime();
  if (!days.has(iso(cur))) cur -= 86400000;
  let n = 0;
  while (days.has(iso(cur))) { n++; cur -= 86400000; }
  return n;
}

function allClues(t: PlayerRow): Clue[] {
  const initials = t.name.split(/\s+/).map((w) => w[0].toUpperCase() + ".").join(" ");
  return [
    { label: "pos", value: `${t.position}|${t.clubs.length}` },
    { label: "country", value: t.country },
    { label: "born", value: `${t.born}.` },
    { label: "first", value: t.clubs[0] },
    { label: "last", value: t.clubs[t.clubs.length - 1] },
    { label: "initials", value: initials },
  ];
}

export async function buildClueState(userId: string, date: string | null = null): Promise<ClueState> {
  const play = await ensurePlay(userId, date);
  const [[t], gs, [stats], streak] = await Promise.all([
    q<PlayerRow>("select id, name, country, position, born, clubs from players where id = $1", [play.player_id]),
    play.guesses.length ? q<PlayerRow>("select id, name, country, position, born, clubs from players where id = any($1::int[])", [play.guesses]) : Promise.resolve([] as PlayerRow[]),
    date ? Promise.resolve([{ players: "0", solved: "0" }]) : q<{ players: string; solved: string }>("select count(*) as players, count(*) filter (where won) as solved from clue_plays where play_date = today_hr() and round = 0 and finished"),
    date ? Promise.resolve(0) : streakOf(userId, play.date),
  ]);
  const by = new Map(gs.map((g) => [g.id, g]));
  const guesses = play.guesses.map((id) => ({ name: by.get(id)!.name, correct: id === t.id }));
  const wrong = guesses.filter((g) => !g.correct).length;
  const shown = play.finished ? 6 : Math.min(6, 2 + wrong);
  const clues = allClues(t).map((c, i) => (i < shown ? c : null));
  return {
    date: play.date, maxGuesses: CLUE_MAX, clues, guesses, finished: play.finished, won: play.won,
    answer: play.finished ? { name: t.name, country: t.country, position: t.position, born: t.born, clubs: t.clubs } : null,
    streak, round: play.round, stats: { players: Number(stats.players), solved: Number(stats.solved) },
  };
}

export async function submitClueGuess(userId: string, playerId: number, date: string | null = null): Promise<"ok" | "finished" | "duplicate" | "unknown"> {
  const play = await ensurePlay(userId, date);
  if (play.finished) return "finished";
  if (play.guesses.includes(playerId)) return "duplicate";
  if (!(await q("select 1 from players where id = $1", [playerId])).length) return "unknown";
  const won = playerId === play.player_id;
  const finished = won || play.guesses.length + 1 >= CLUE_MAX;
  await q(
    `update clue_plays set guesses = guesses || $2::int, finished = $3, won = $4,
            finished_at = case when $3 then now() end
      where user_id = $1 and play_date = coalesce($7::date, today_hr()) and round = $6 and not finished and cardinality(guesses) = $5`,
    [userId, playerId, finished, won, play.guesses.length, play.round, date],
  );
  return "ok";
}

