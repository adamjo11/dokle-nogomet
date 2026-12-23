"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DICTS, LANGS, LOCALE, type Lang } from "./i18n/index";
import type { Key } from "./i18n/hr";
import { CODE } from "./flags";

type Vars = Record<string, string | number>;
type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: Key, v?: Vars) => string; country: (hr: string) => string; pos: (hr: string) => string };

const UK: Record<string, Record<Lang, string>> = {
  GB_ENG: { hr: "Engleska", en: "England", de: "England", es: "Inglaterra", it: "Inghilterra" },
  GB_WLS: { hr: "Wales", en: "Wales", de: "Wales", es: "Gales", it: "Galles" },
  GB_SCT: { hr: "Škotska", en: "Scotland", de: "Schottland", es: "Escocia", it: "Scozia" },
  GB_NIR: { hr: "Sjeverna Irska", en: "Northern Ireland", de: "Nordirland", es: "Irlanda del Norte", it: "Irlanda del Nord" },
};

const C = createContext<Ctx>({ lang: "hr", setLang() {}, t: (k) => DICTS.hr[k], country: (c) => c, pos: (p) => p });
export const useI18n = () => useContext(C);
export const useT = () => useContext(C).t;

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setL] = useState<Lang>("hr");
  useEffect(() => {
    try { const s = localStorage.getItem("lang") as Lang | null; if (s && (LANGS as readonly string[]).includes(s)) setL(s); } catch {}
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = useCallback((l: Lang) => { setL(l); try { localStorage.setItem("lang", l); } catch {} }, []);
  const value = useMemo<Ctx>(() => {
    const d = DICTS[lang];
    let dn: Intl.DisplayNames | null = null;
    try { dn = new Intl.DisplayNames([LOCALE[lang]], { type: "region" }); } catch {}
    const cache = new Map<string, string>();
    return {
      lang, setLang,
      t: (k, v) => {
        let s: string = d[k] ?? DICTS.hr[k] ?? k;
        // množina: {n|jedan|dva-četiri|pet+} (hrvatska pravila: 1 bod, 2 boda, 5 bodova, 11 bodova, 21 bod)
        if (v) s = s.replace(/\{(\w+)\|([^|{}]*)\|([^|{}]*)\|([^|{}]*)\}/g, (_m, name: string, one: string, few: string, many: string) => {
          const n = Math.abs(Number(v[name]));
          const num = String(v[name]);
          if (!Number.isInteger(n)) return `${num} ${many}`;
          const m10 = n % 10, m100 = n % 100;
          return `${num} ${m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many}`;
        });
        if (v) for (const x in v) s = s.split(`{${x}}`).join(String(v[x]));
        return s;
      },
      pos: (p) => (d[`pos.${p}` as Key] ?? p),
      country: (c) => {
        if (lang === "hr") return c;
        const hit = cache.get(c); if (hit) return hit;
        const code = CODE[c] as string | undefined;
        let out = c;
        if (code && UK[code]) out = UK[code][lang];
        else if (code && dn) { try { out = dn.of(code) ?? c; } catch {} }
        cache.set(c, out); return out;
      },
    };
  }, [lang, setLang]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
