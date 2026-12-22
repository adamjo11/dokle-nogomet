"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { readCache, writeCache } from "@/lib/clientCache";

const GAMES = [
  { href: "/", label: "Igre", ic: "🏠" },
  { href: "/finale", label: "Do finala", ic: "🏆" },
  { href: "/karijera", label: "Karijera", ic: "🧭" },
  { href: "/igrac", label: "Igrač", ic: "🕵️" },
  { href: "/bingo", label: "Bingo", ic: "🎯" },
];

export default function Nav() {
  const path = usePathname();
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
          <nav className="tabs" aria-label="Igre">
            {GAMES.map((g) => (
              <Link key={g.href} href={g.href} className={"tab" + (on(g.href) ? " on" : "")} aria-current={on(g.href) ? "page" : undefined}>
                <span className="ic">{g.ic}</span>{g.label}
              </Link>
            ))}
          </nav>
          <Link href="/profil" className="me-chip" aria-label="Moj profil"><i>{me?.avatar ?? "👤"}</i><span>{me?.name ?? "Profil"}</span></Link>
        </div>
      </header>
      <nav className="bottom" aria-label="Igre">
        {GAMES.map((g) => (
          <Link key={g.href} href={g.href} className={on(g.href) ? "on" : ""} aria-current={on(g.href) ? "page" : undefined}>
            <span className="ic">{g.ic}</span>{g.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
