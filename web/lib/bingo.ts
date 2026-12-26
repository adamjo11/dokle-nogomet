import { q } from "./db";

export const MAX_MISTAKES = 5;
export type Crit = { kind: "club" | "country" | "tag"; value: string };
type P = { id: number; name: string; country: string; clubs: string[]; tags: string[] };

const matches = (p: P, c: Crit) => (c.kind === "club" ? p.clubs.includes(c.value) : c.kind === "tag" ? p.tags.includes(c.value) : p.country === c.value);

// Indeks klub/država -> skup id-eva igrača (pretraga kandidata bez prolaska kroz sve igrače)
type Idx = { club: Map<string, Set<number>>; country: Map<string, Set<number>>; tag: Map<string, Set<number>> };
let cache: { at: number; players: P[]; idx: Idx } | null = null;
async function load() {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache;
  const rows = await q<P>("select id, name, country, clubs, tags from players where active order by id");
  const idx: Idx = { club: new Map(), country: new Map(), tag: new Map() };
  const add = (m: Map<string, Set<number>>, k: string, id: number) => { let s = m.get(k); if (!s) m.set(k, (s = new Set())); s.add(id); };
  for (const p of rows) { for (const c of p.clubs) add(idx.club, c, p.id); add(idx.country, p.country, p.id); for (const t of p.tags) add(idx.tag, t, p.id); }
  cache = { at: Date.now(), players: rows, idx };
  return cache;
}
async function players(): Promise<P[]> { return (await load()).players; }
const setOf = (idx: Idx, c: Crit) => (c.kind === "club" ? idx.club : c.kind === "tag" ? idx.tag : idx.country).get(c.value) ?? new Set<number>();

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// može li se svih 9 polja popuniti međusobno različitim igračima (Kuhnov algoritam)
function solvable(cands: number[][]): boolean {
  const owner = new Map<number, number>();
  const tryCell = (c: number, seen: Set<number>): boolean => {
    for (const p of cands[c]) {
      if (seen.has(p)) continue;
      seen.add(p);
      const o = owner.get(p);
      if (o === undefined || tryCell(o, seen)) { owner.set(p, c); return true; }
    }
    return false;
  };
  for (let c = 0; c < cands.length; c++) if (!tryCell(c, new Set())) return false;
  return true;
}

export type Grid = { rows: Crit[]; cols: Crit[] };

export function cellCandidates(idx: Idx, g: Grid): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const a = setOf(idx, g.rows[r]), b = setOf(idx, g.cols[c]);
    const [small, big] = a.size <= b.size ? [a, b] : [b, a];
    out.push([...small].filter((id) => big.has(id)).sort((x, y) => x - y));
  }
  return out;
}

const grids = new Map<string, Grid>();
export async function gridFor(seed: string): Promise<Grid> {
  const hit = grids.get(seed);
  if (hit) return hit;
  // mreža se sprema u bazu: nova instanca ne mora učitavati sve igrače ni ponovno generirati mrežu
  const [row] = await q<{ grid: Grid }>("select grid from bingo_grids where seed = $1", [seed]);
  if (row) { grids.set(seed, row.grid); return row.grid; }
  const g = await generateGrid(seed);
  await q("insert into bingo_grids(seed, grid) values ($1, $2::jsonb) on conflict do nothing", [seed, JSON.stringify(g)]);
  const [saved] = await q<{ grid: Grid }>("select grid from bingo_grids where seed = $1", [seed]);
  const out = saved?.grid ?? g;
  grids.set(seed, out);
  if (grids.size > 300) grids.delete(grids.keys().next().value as string);
  return out;
}

async function generateGrid(date: string): Promise<Grid> {
  const { players: all, idx } = await load();
  const clubCount = new Map<string, number>(), countryCount = new Map<string, number>();
  for (const p of all) { for (const c of new Set(p.clubs)) clubCount.set(c, (clubCount.get(c) ?? 0) + 1); countryCount.set(p.country, (countryCount.get(p.country) ?? 0) + 1); }
  const clubs = [...clubCount].filter(([, n]) => n >= 40).map(([c]) => c).sort();
  const countries = [...countryCount].filter(([, n]) => n >= 30).map(([c]) => c).sort();
  const tagKeys = [...idx.tag].filter(([, set]) => set.size >= 12).map(([k]) => k).sort();
  const rand = rng("bingo:" + date);
  const pick = <T,>(a: T[], n: number) => { const b = [...a]; const o: T[] = []; while (o.length < n && b.length) o.push(b.splice(Math.floor(rand() * b.length), 1)[0]); return o; };
  let best: { g: Grid; score: number } | null = null;
  for (let i = 0; i < 4000; i++) {
    const rowClubs = pick(clubs, 3);
    const nCountryCols = rand() < 0.5 ? 1 : 2;
    const colCrit: Crit[] = [
      ...pick(countries, nCountryCols).map((value) => ({ kind: "country" as const, value })),
      ...pick(clubs.filter((c) => !rowClubs.includes(c)), 3 - nCountryCols).map((value) => ({ kind: "club" as const, value })),
    ];
    // ponekad jedan stupac postaje oznaka (svjetski prvak, najbolji strijelac lige...)
    if (tagKeys.length && rand() < 0.35) colCrit[colCrit.length - 1] = { kind: "tag", value: tagKeys[Math.floor(rand() * tagKeys.length)] };
    if (new Set(colCrit.map((c) => c.value)).size < 3) continue;
    const g: Grid = { rows: rowClubs.map((value) => ({ kind: "club" as const, value })), cols: colCrit };
    const cands = cellCandidates(idx, g);
    const min = Math.min(...cands.map((c) => c.length));
    if (min < 1 || !solvable(cands)) continue;
    const score = Math.min(min, 3) * 100 + cands.reduce((s, c) => s + Math.min(c.length, 4), 0);
    if (!best || score > best.score) best = { g, score };
    if (min >= 2 && i > 300) break;
  }
  return best?.g ?? { rows: clubs.slice(0, 3).map((value) => ({ kind: "club" as const, value })), cols: countries.slice(0, 3).map((value) => ({ kind: "country" as const, value })) };
}


export const BOX_SECS = 180;
export type BingoState = {
  date: string; started: boolean; secsLeft: number; total: number; rows: Crit[]; cols: Crit[];
  entries: string[][]; score: number; finished: boolean;
  totals: number[] | null; // nakon kraja: koliko je igrača ukupno moguće po polju
};

const SEL = `select entries, score, finished, round, seed, play_date::text as date, started_at is not null as started,
  coalesce(extract(epoch from now() - started_at), 0)::float as el from bingo_plays where user_id = $1 and play_date = coalesce($2::date, today_hr()) and round = $3 limit 1`;
type Play = { entries: Record<string, number[]>; score: number; finished: boolean; round: number; seed: string | null; date: string; started: boolean; el: number };
// date: arhivski datum (round 1, ne ulazi u bodovanje) ili null za današnju igru (round 0)
async function ensure(userId: string, date: string | null): Promise<Play> {
  const args = [userId, date, date ? 1 : 0];
  let [hit] = await q<Play>(SEL, args);
  if (!hit) {
    await q("insert into bingo_plays(user_id, play_date, round) values ($1, coalesce($2::date, today_hr()), $3) on conflict do nothing", args);
    [hit] = await q<Play>(SEL, args);
  }
  if (hit.started && !hit.finished && hit.el >= BOX_SECS) {
    await q("update bingo_plays set finished = true, finished_at = started_at + make_interval(secs => $2) where user_id = $1 and play_date = coalesce($3::date, today_hr()) and round = $4 and not finished", [userId, BOX_SECS, date, date ? 1 : 0]);
    hit.finished = true;
  }
  return hit;
}

export async function bingoStart(userId: string, date: string | null = null) {
  await ensure(userId, date);
  await q("update bingo_plays set started_at = now() where user_id = $1 and play_date = coalesce($2::date, today_hr()) and round = $3 and started_at is null", [userId, date, date ? 1 : 0]);
}

export async function bingoState(userId: string, date: string | null = null): Promise<BingoState> {
  const play = await ensure(userId, date);
  const base = { date: play.date, started: play.started, total: BOX_SECS, score: play.score, finished: play.finished };
  if (!play.started) return { ...base, secsLeft: BOX_SECS, rows: [], cols: [], entries: Array.from({ length: 9 }, () => []), totals: null };
  const g = await gridFor(play.seed ?? play.date);
  const ids = [...new Set(Object.values(play.entries).flat())];
  const names = ids.length ? await q<{ id: number; name: string }>("select id, name from players where id = any($1::int[])", [ids]) : [];
  const byId = new Map(names.map((p) => [p.id, p.name]));
  const entries = Array.from({ length: 9 }, (_, i) => (play.entries[String(i)] ?? []).map((id) => byId.get(id) ?? "?"));
  let totals: number[] | null = null;
  if (play.finished) totals = cellCandidates((await load()).idx, g).map((c) => c.length);
  return { ...base, secsLeft: play.finished ? 0 : Math.max(0, Math.ceil(BOX_SECS - play.el)), rows: g.rows, cols: g.cols, entries, totals };
}

export async function bingoGuess(userId: string, cell: number, playerId: number, date: string | null = null): Promise<"ok" | "wrong" | "used" | "finished" | "unknown" | "notstarted" | "bad"> {
  const play = await ensure(userId, date);
  if (!play.started) return "notstarted";
  if (play.finished) return "finished";
  if (!Number.isInteger(cell) || cell < 0 || cell > 8) return "bad";
  const [p] = await q<P>("select id, name, country, clubs, tags from players where id = $1", [playerId]);
  if (!p) return "unknown";
  const cur = play.entries[String(cell)] ?? [];
  if (cur.includes(playerId)) return "used";
  const g = await gridFor(play.seed ?? play.date);
  if (!(matches(p, g.rows[Math.floor(cell / 3)]) && matches(p, g.cols[cell % 3]))) return "wrong";
  const n = await q(
    `update bingo_plays set entries = jsonb_set(entries, array[$2::text], coalesce(entries->$2, '[]'::jsonb) || to_jsonb($3::int)), score = score + 1, last_at = now()
      where user_id = $1 and play_date = coalesce($4::date, today_hr()) and round = $5 and not finished and started_at + interval '${BOX_SECS} seconds' > now()
        and not coalesce(entries->$2, '[]'::jsonb) @> to_jsonb($3::int) returning 1`,
    [userId, String(cell), playerId, date, date ? 1 : 0]);
  return n.length ? "ok" : "used";
}

export async function bingoGiveUp(userId: string, date: string | null = null) {
  await ensure(userId, date);
  await q("update bingo_plays set finished = true, finished_at = now() where user_id = $1 and play_date = coalesce($2::date, today_hr()) and round = $3 and started_at is not null and not finished", [userId, date, date ? 1 : 0]);
}

// ---- Admin: provjera i opcije za ručno zadanu mrežu ----
export async function bingoOptions(): Promise<{ clubs: { v: string; n: number }[]; countries: { v: string; n: number }[]; tags: { v: string; n: number }[] }> {
  const { players: all } = await load();
  const cl = new Map<string, number>(), co = new Map<string, number>();
  for (const p of all) { for (const c of new Set(p.clubs)) cl.set(c, (cl.get(c) ?? 0) + 1); co.set(p.country, (co.get(p.country) ?? 0) + 1); }
  const f = (m: Map<string, number>) => [...m].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n || a.v.localeCompare(b.v));
  const tg = new Map<string, number>();
  for (const p of all) for (const t of p.tags) tg.set(t, (tg.get(t) ?? 0) + 1);
  return { clubs: f(cl), countries: f(co), tags: f(tg) };
}
export async function gridInfo(g: Grid): Promise<{ counts: number[]; examples: string[][]; solvable: boolean }> {
  const { players: all, idx } = await load();
  const names = new Map(all.map((p) => [p.id, p.name]));
  const cands = cellCandidates(idx, g);
  return { counts: cands.map((c) => c.length), examples: cands.map((c) => c.slice(0, 3).map((id) => names.get(id) ?? "?")), solvable: cands.every((c) => c.length > 0) && solvable(cands) };
}
