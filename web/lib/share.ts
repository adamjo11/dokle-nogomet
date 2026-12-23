// Dijeljenje rezultata: na mobitelu otvara izbornik za dijeljenje, inače kopira tekst. Uvijek dodaje poveznicu.
export async function shareResult(text: string, link?: string): Promise<boolean> {
  const url = link ?? (typeof location !== "undefined" ? location.origin : "");
  const full = url ? `${text}\n${url}` : text;
  try {
    const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
    const mobile = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
    if (mobile && nav.share) {
      await nav.share({ text: full });
      return true;
    }
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return false; // korisnik je zatvorio izbornik
  }
  try { await navigator.clipboard.writeText(full); return true; } catch { return false; }
}
