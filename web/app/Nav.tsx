"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import * as F from "country-flag-icons/react/3x2";
import { readCache, writeCache } from "@/lib/clientCache";
import { useI18n } from "@/lib/i18n";
import { LANGS, FLAG_OF, DICTS, type Lang } from "@/lib/i18n/index";
import type { Key } from "@/lib/i18n/hr";

const GAMES: { href: string; k: Key; no: number }[] = [
  { href: "/", k: "nav.games", no: 1 },
  { href: "/finale", k: "nav.finale", no: 2 },
  { href: "/karijera", k: "nav.career", no: 3 },
  { href: "/igrac", k: "nav.player", no: 4 },
  { href: "/bingo", k: "nav.bingo", no: 5 },
  { href: "/kviz", k: "nav.quiz", no: 6 },
];

function LFlag({ l }: { l: Lang }) {
  const C = F[FLAG_OF[l] as keyof typeof F] as React.ComponentType<React.SVGProps<SVGSVGElement>>;
  return <C className="flag" aria-hidden role="img" />;
}

function LangPicker() {
  const { lang, setLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  return (
    <div className="lang" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={t("nav.lang")}>
        <LFlag l={lang} /><span>{lang}</span>
      </button>
      {open && (
        <div className="lmenu" role="listbox">
          {LANGS.map((l) => (
            <button key={l} type="button" role="option" aria-selected={l === lang} className={l === lang ? "on" : ""} onClick={() => { setLang(l); setOpen(false); }}>
              <LFlag l={l} />{DICTS[l]["c.langName"]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Nav() {
  const path = usePathname();
  const { t } = useI18n();
  const [me, setMe] = useState<{ name: string | null; avatar: string | null } | null>(null);
  const prev = useRef<string | null>(null);
  useEffect(() => {
    // profil se mijenja samo na /profil: ostale prijelaze ne opterećujemo dodatnim upitom
    const c = readCache<typeof me>("me");
    if (c && !me) setMe(c);
    if (!me || prev.current === "/profil" || path === "/profil") {
      fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then((m) => { setMe(m); writeCache("me", m); }).catch(() => {});
    }
    prev.current = path;
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  return (
    <>
      <header className="nav">
        <div className="nav-in">
          <Link href="/" className="brand"><i>⚽</i><b className="bt"><span>Do</span> finala</b></Link>
          <nav className="tabs" aria-label={t("nav.games")}>
            {GAMES.map((g) => (
              <Link key={g.href} href={g.href} className={"tab" + (on(g.href) ? " on" : "")} aria-current={on(g.href) ? "page" : undefined}>
                <span className="no">{g.no}</span>{t(g.k)}
              </Link>
            ))}
          </nav>
          <Link href="/lige" className={"lg-chip" + (on("/lige") ? " on" : "")} aria-label={t("nav.leagues")} title={t("nav.leagues")}><i aria-hidden>🏆</i></Link>
          <LangPicker />
          <Link href="/profil" className="me-chip" aria-label={t("nav.profile")}><i>{me?.avatar ?? "👤"}</i><span>{me?.name ?? t("nav.profile")}</span></Link>
        </div>
      </header>
      <nav className="bottom" aria-label={t("nav.games")}>
        {GAMES.map((g) => (
          <Link key={g.href} href={g.href} className={on(g.href) ? "on" : ""} aria-current={on(g.href) ? "page" : undefined}>
            <span className="no">{g.no}</span>{t(g.k)}
          </Link>
        ))}
      </nav>
    </>
  );
}
