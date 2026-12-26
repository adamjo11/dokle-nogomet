import { q } from "./db";

// Arhiva: prošli dani od ovog datuma mogu se igrati, ali ne ulaze u bodovanje.
export const ARCHIVE_START = "2026-12-23";

// Vraća { date } za valjan arhivski datum, { date: null } kad datuma nema (današnja igra) i { bad: true } kad je datum nevaljan.
export async function archiveDate(v: unknown): Promise<{ date: string | null; bad: boolean }> {
  if (v === undefined || v === null || v === "") return { date: null, bad: false };
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) return { date: null, bad: true };
  const [r] = await q<{ ok: boolean }>("select $1::date >= archive_start() and $1::date < today_hr() as ok", [v]);
  return r?.ok ? { date: v, bad: false } : { date: null, bad: true };
}
export const badDate = () => Response.json({ error: "datum nije u arhivi" }, { status: 400 });
