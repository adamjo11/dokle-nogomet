// Iz ručno odabranih razina (20–300) računa težine tako da udio svakog odgovora pada u raspon svoje razine.
export const TIERS = [20, 40, 80, 120, 160, 200, 300];
const LO: Record<number, number> = { 20: 0.2, 40: 0.1, 80: 0.05, 120: 0.025, 160: 0.01, 200: 0.005, 300: 0.0005 };
const HI: Record<number, number> = { 20: 1, 40: 0.2, 80: 0.1, 120: 0.05, 160: 0.025, 200: 0.01, 300: 0.005 };
const SCALE = 100000;

export function tierOf(share: number): number {
  for (const [t, k] of [[0.2, 20], [0.1, 40], [0.05, 80], [0.025, 120], [0.01, 160], [0.005, 200]] as [number, number][]) if (share >= t) return k;
  return 300;
}

export function tierWeights(assign: Record<string, number>): Record<string, number> | null {
  const counts: Record<number, number> = {};
  for (const k of Object.values(assign)) counts[k] = (counts[k] ?? 0) + 1;
  const ts = TIERS.filter((t) => counts[t]);
  if (!ts.length) return null;
  // za zadanu marginu m udjeli razine su u [LO+m, HI-m]; tražimo najveću izvedivu m
  const build = (m: number) => {
    const a = (t: number) => LO[t] + (t === 300 ? 0 : m);
    const b = (t: number) => HI[t] - (t === 20 ? 0 : m);
    const lo = ts.reduce((s, t) => s + counts[t] * a(t), 0);
    const hi = ts.reduce((s, t) => s + counts[t] * b(t), 0);
    if (lo > 1 || hi < 1 || ts.some((t) => a(t) > b(t))) return null;
    const lam = hi === lo ? 0 : (1 - lo) / (hi - lo);
    const sh: Record<number, number> = {};
    for (const t of ts) sh[t] = a(t) + lam * (b(t) - a(t));
    return sh;
  };
  let best = build(0), lo = 0, hi = 0.05;
  if (!best) return null;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2, r = build(mid);
    if (r) { best = r; lo = mid; } else hi = mid;
  }
  const sh = best as Record<number, number>;
  const w: Record<string, number> = {};
  for (const [id, k] of Object.entries(assign)) w[id] = Math.max(1, Math.round(sh[k] * SCALE));
  const total = Object.values(w).reduce((x, y) => x + y, 0);
  for (const [id, k] of Object.entries(assign)) if (tierOf(w[id] / total) !== k) return null;
  return w;
}
