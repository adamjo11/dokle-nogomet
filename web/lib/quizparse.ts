// Razčlanjivanje skupnog unosa kviz pitanja.
// Format (blokovi odvojeni praznim retkom):
//   Pitanje?
//   *Točan odgovor        (oznaka * ili + ispred točnog)
//   Netočan 1
//   Netočan 2
//   Netočan 3
//   > Neobavezno objašnjenje
export type ParsedQ = { question: string; options: string[]; correct: number; explanation: string | null };

export function parseQuiz(text: string): { items: ParsedQ[]; errors: string[] } {
  const items: ParsedQ[] = [], errors: string[] = [];
  const blocks = text.replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
  blocks.forEach((b, bi) => {
    const tag = `Pitanje ${bi + 1}`;
    let explanation: string | null = null;
    const lines = b.filter((l) => { if (l.startsWith(">")) { explanation = l.slice(1).trim() || null; return false; } return true; });
    const [question, ...opts] = lines;
    if (!question || question.length < 8) return void errors.push(`${tag}: pitanje je prekratko.`);
    if (question.length > 300) return void errors.push(`${tag}: pitanje je predugo.`);
    if (opts.length !== 4) return void errors.push(`${tag}: treba točno 4 odgovora, a ima ih ${opts.length}.`);
    let correct = -1, bad = false;
    const options = opts.map((o, i) => {
      const star = /^[*+]/.test(o);
      if (star) { if (correct >= 0) bad = true; correct = i; }
      return o.replace(/^[*+]\s*/, "").trim();
    });
    if (bad || correct < 0) return void errors.push(`${tag}: označi točno jedan točan odgovor znakom * na početku retka.`);
    if (options.some((o) => !o || o.length > 120)) return void errors.push(`${tag}: odgovori moraju imati 1 do 120 znakova.`);
    if (new Set(options.map((o) => o.toLowerCase())).size !== 4) return void errors.push(`${tag}: odgovori moraju biti međusobno različiti.`);
    if (explanation && (explanation as string).length > 300) return void errors.push(`${tag}: objašnjenje je predugo.`);
    items.push({ question, options, correct, explanation });
  });
  if (!blocks.length) errors.push("Nema pitanja.");
  return { items, errors };
}

export function shuffleQ(p: ParsedQ): ParsedQ {
  const idx = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return { ...p, options: idx.map((i) => p.options[i]), correct: idx.indexOf(p.correct) };
}
