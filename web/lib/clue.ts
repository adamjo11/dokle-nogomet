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

async function ensurePlay(userId: string): Promise<PlayRow & { date: string }> {
  const sel = "select player_id, guesses, finished, won, round, play_date::text as date from clue_plays where user_id = $1 and play_date = today_hr() order by round desc limit 1";
  const [hit] = await q<PlayRow & { date: string }>(sel, [userId]);
  if (hit) return hit;
  await q(`insert into clue_plays(user_id, play_date, player_id) values ($1, today_hr(), clue_player_of(today_hr())) on conflict do nothing`, [userId]);
  return (await q<PlayRow & { date: string }>(sel, [userId]))[0];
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
    { label: "Pozicija", value: `${t.position}, ${t.clubs.length} ${t.clubs.length >= 5 ? "klubova" : "kluba"} u karijeri` },
    { label: "Država", value: t.country },
    { label: "Godište", value: `${t.born}.` },
    { label: "Prvi klub", value: t.clubs[0] },
    { label: "Zadnji klub", value: t.clubs[t.clubs.length - 1] },
    { label: "Inicijali", value: initials },
  ];
}

export async function buildClueState(userId: string): Promise<ClueState> {
  const play = await ensurePlay(userId);
  const [[t], gs, [stats], streak] = await Promise.all([
    q<PlayerRow>("select id, name, country, position, born, clubs from players where id = $1", [play.player_id]),
    play.guesses.length ? q<PlayerRow>("select id, name, country, position, born, clubs from players where id = any($1::int[])", [play.guesses]) : Promise.resolve([] as PlayerRow[]),
    q<{ players: string; solved: string }>("select count(*) as players, count(*) filter (where won) as solved from clue_plays where play_date = today_hr() and round = 0 and finished"),
    streakOf(userId, play.date),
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

export async function submitClueGuess(userId: string, playerId: number): Promise<"ok" | "finished" | "duplicate" | "unknown"> {
  const play = await ensurePlay(userId);
  if (play.finished) return "finished";
  if (play.guesses.includes(playerId)) return "duplicate";
  if (!(await q("select 1 from players where id = $1", [playerId])).length) return "unknown";
  const won = playerId === play.player_id;
  const finished = won || play.guesses.length + 1 >= CLUE_MAX;
  await q(
    `update clue_plays set guesses = guesses || $2::int, finished = $3, won = $4,
            finished_at = case when $3 then now() end
      where user_id = $1 and play_date = today_hr() and round = $6 and not finished and cardinality(guesses) = $5`,
    [userId, playerId, finished, won, play.guesses.length, play.round],
  );
  return "ok";
}

// Dodatna (probna) runda sa slucajnim igracem; ne ulazi u ljestvice ni serije.
export async function newClueRound(userId: string): Promise<void> {
  await ensurePlay(userId);
  await q(
    `insert into clue_plays(user_id, play_date, round, player_id)
     select $1, today_hr(), coalesce(max(round), 0) + 1, (select id from players where active order by random() limit 1)
       from clue_plays where user_id = $1 and play_date = today_hr()`,
    [userId],
  );
}
