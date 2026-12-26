"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/hr";
import type { ArchDay, ArchState } from "../api/archive/route";

const GAMES: { k: "finale" | "karijera" | "igrac" | "bingo" | "kviz"; href: string; ic: string; name: Key }[] = [
  { k: "finale", href: "/finale", ic: "🏆", name: "nav.finale" },
  { k: "karijera", href: "/karijera", ic: "🧭", name: "career.share" },
  { k: "igrac", href: "/igrac", ic: "🕵️", name: "player.share" },
  { k: "bingo", href: "/bingo", ic: "🎯", name: "bingo.share" },
  { k: "kviz", href: "/kviz", ic: "🧠", name: "hub.kviz.t" },
];
const fmt = (d: string) => { const [y, m, day] = d.split("-"); return `${Number(day)}.${Number(m)}.${y}.`; };

export default function Arhiva() {
  const t = useT();
  const [days, setDays] = useState<ArchDay[] | null>(null);
  useEffect(() => {
    fetch("/api/archive", { cache: "no-store" }).then((r) => r.json()).then((j) => setDays(j.days ?? [])).catch(() => setDays([]));
  }, []);
  const mark = (s: ArchState) => (s === "done" ? "✓ " : s === "playing" ? "● " : "");
  return (
    <main>
      <h1>{t("arch.h1a")} <span>{t("arch.h1b")}</span></h1>
      <p className="sub">{t("arch.sub")}</p>
      {days && !days.length && <p className="mut">{t("arch.empty")}</p>}
      {days?.map((d) => (
        <div key={d.date} className="card" style={{ marginBottom: 12 }}>
          <h2 style={{ marginTop: 0 }}>📚 {fmt(d.date)}</h2>
          <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
            {GAMES.map((g) => {
              const s: ArchState = g.k === "kviz" ? d.kviz.state : d[g.k];
              const label = s === "regular" ? t("arch.played") : s === "na" ? t("arch.noContent") : g.k === "kviz" && d.kviz.done > 0 ? t("arch.quizOf", { n: d.kviz.done, m: d.kviz.total }) : "";
              const inner = (
                <>
                  <span aria-hidden>{g.ic}</span> <b>{mark(s)}{t(g.name)}</b>
                  {label && <><br /><small className="mut">{label}</small></>}
                </>
              );
              const style = { display: "block", padding: "10px 12px", borderRadius: 12, border: "1.5px solid var(--line)", textDecoration: "none", color: "inherit", background: s === "done" ? "rgba(46,226,122,.12)" : "var(--card2)" } as const;
              return s === "regular" || s === "na"
                ? <div key={g.k} style={{ ...style, opacity: 0.55 }}>{inner}</div>
                : <Link key={g.k} href={`${g.href}?datum=${d.date}`} style={style}>{inner}</Link>;
            })}
          </div>
        </div>
      ))}
      <p className="mut fine"><Link href="/">← {t("nav.games")}</Link></p>
    </main>
  );
}
