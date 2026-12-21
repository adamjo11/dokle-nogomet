"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const GAMES = [
  { href: "/", label: "Igre", ic: "🏠" },
  { href: "/finale", label: "Do finala", ic: "🏆" },
  { href: "/karijera", label: "Karijera", ic: "🧭" },
  { href: "/igrac", label: "Igrač", ic: "🕵️" },
  { href: "/bingo", label: "Bingo", ic: "🎯" },
];

export default function Nav() {
  const path = usePathname();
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
