"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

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
  useEffect(() => { fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then(setMe).catch(() => {}); }, [path]);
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
