import { q } from "./db";

export type PointsRow = { id: string; display: string; km: number; percent: number; hits: number; mine: boolean };
export type PointsCategory = { category: string; mine: { input: string | null; status: string; km: number } | null; top: PointsRow[]; total: number };

// Bodovi (koraci) koje svaki odgovor trenutno donosi, po današnjim kategorijama.
// Poziva se SAMO nakon što je korisnik završio današnju partiju, da se ne otkrivaju odgovori tijekom igre.
export async function pointsForPlay(playId: string, edition: string, limit = 1000): Promise<PointsCategory[]> {
  const cats = await q<{ pos: number; category_id: number; category: string; input: string | null; status: string; km: number; answer_id: string | null }>(
    `select pa.pos::int, pa.category_id, c.name as category, pa.raw_input as input, pa.status, pa.km, pa.answer_id::text
       from play_answers pa join categories c on c.id = pa.category_id
      where pa.play_id = $1 order by pa.pos`,
    [playId],
  );
  const out: PointsCategory[] = [];
  for (const c of cats) {
    // prozorske funkcije se računaju prije LIMIT-a, pa total i n vrijede za cijelu kategoriju
    const rows = await q<{ id: string; display: string; w: string; hits: string; total: string; n: string }>(
      `select id::text, display, (prior_weight + hits)::text as w, hits::text,
              (sum(prior_weight + hits) over ())::text as total, (count(*) over ())::text as n
         from answers where category_id = $1 and status = 'approved'
        order by prior_weight + hits desc, display limit $2`,
      [c.category_id, limit],
    );
    const total = Number(rows[0]?.total) || 1;
    // isti pragovi kao pri bodovanju igre (SQL km_for_share)
    const km = (share: number) => (share >= 0.2 ? 20 : share >= 0.1 ? 40 : share >= 0.05 ? 80 : share >= 0.025 ? 120 : share >= 0.01 ? 160 : share >= 0.005 ? 200 : 300);
    out.push({
      category: c.category,
      mine: { input: c.input, status: c.status, km: c.km },
      total: Number(rows[0]?.n ?? 0),
      top: rows.map((r) => ({
        id: r.id, display: r.display, hits: Number(r.hits),
        km: km(Number(r.w) / total), percent: Math.round((Number(r.w) / total) * 1000) / 10,
        mine: c.answer_id === r.id,
      })),
    });
  }
  return out;
}
