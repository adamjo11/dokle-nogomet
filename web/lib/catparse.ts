// Pretvara tekst popisa odgovora u odgovore s težinama (isti postupak kao db/seed/build.py).
const EXTRA: Record<string, string> = { đ: "d", Đ: "d", ł: "l", Ł: "l", ø: "o", Ø: "o", ß: "ss", æ: "ae" };

export function norm(t: string): string {
  let s = "";
  for (const ch of t) s += EXTRA[ch] ?? ch;
  s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return s.replace(/[^a-z0-9]+/g, " ").trim();
}

export function slugify(t: string): string {
  return norm(t).replace(/ /g, "-");
}

const TH: [number, number][] = [[0.2, 20], [0.1, 40], [0.05, 80], [0.025, 120], [0.01, 160], [0.005, 200], [0, 300]];
export function tier(sh: number): number {
  for (const [t, k] of TH) if (sh >= t) return k;
  return 300;
}
const REF = [0, 0.14, 0.07, 0.035, 0.016, 0.0072, 0.003];
export const TOTAL = 20000;

export function shares(n: number): number[] {
  if (n >= 8) {
    for (let s = 0.8; s < 6; s += 0.05) {
      const w = Array.from({ length: n }, (_, i) => Math.pow(i + 1, -s));
      const t = w.reduce((a, b) => a + b, 0);
      const sh = w.map((x) => x / t);
      if (new Set(sh.map(tier)).size === 7) return sh;
    }
  }
  const idx = n > 1 ? Array.from({ length: n }, (_, i) => Math.round((i * 6) / Math.max(1, n - 1))) : [0];
  const sh = idx.map((k) => (k ? REF[k] : 0));
  sh[0] = 1 - sh.reduce((a, b) => a + b, 0);
  return sh;
}

export type ParsedAnswer = { display: string; aliases: string[]; weight: number; points: number; percent: number };

export function parseAnswers(text: string, person: boolean): { answers: ParsedAnswer[]; warnings: string[] } {
  const warnings: string[] = [];
  const out: { display: string; aliases: string[] }[] = [];
  const seen = new Set<string>();
  const owner = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [d, ...rest] = line.split("|");
    const display = d.trim().slice(0, 80);
    const al = rest.join("|").split(",").map((x) => x.trim()).filter(Boolean);
    const n = norm(display);
    if (!n) { warnings.push(`Prazan redak: "${line}"`); continue; }
    if (seen.has(n)) { warnings.push(`Duplikat: ${display}`); continue; }
    const names = [n, ...al.map(norm)];
    if (person && display.split(/\s+/).length > 1) names.push(norm(display.split(/\s+/).pop() as string));
    const keep: string[] = [];
    for (const x of new Set(names.filter(Boolean))) {
      const o = owner.get(x);
      if (o && o !== n) { warnings.push(`Alias "${x}" (${display}) već pripada "${o}"`); continue; }
      owner.set(x, n); keep.push(x);
    }
    seen.add(n);
    out.push({ display, aliases: keep });
  }
  const sh = shares(out.length);
  return {
    answers: out.map((a, i) => ({ ...a, weight: Math.max(1, Math.round(sh[i] * TOTAL)), points: tier(sh[i]), percent: Math.round(sh[i] * 1000) / 10 })),
    warnings,
  };
}
