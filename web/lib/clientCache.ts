// Predmemorija stanja igre u sessionStorage: stranica se prikaže odmah, a svježe stanje s poslužitelja ga zamijeni (stale-while-revalidate).
const day = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Zagreb" });
export function readCache<T>(key: string): T | null {
  try {
    const r = JSON.parse(sessionStorage.getItem("c:" + key) ?? "null");
    return r && r.d === day() ? (r.v as T) : null;
  } catch { return null; }
}
export function writeCache(key: string, v: unknown) {
  try { sessionStorage.setItem("c:" + key, JSON.stringify({ d: day(), v })); } catch { /* puna/isključena pohrana */ }
}
