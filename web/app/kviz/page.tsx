"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { readCache, writeCache } from "@/lib/clientCache";
import { useT } from "@/lib/i18n";
import { useArchive, readArchive } from "@/lib/archiveClient";
import ArchiveBanner from "../ArchiveBanner";
import type { Key } from "@/lib/i18n/hr";

type L = { league: string; ready: boolean; state: "new" | "playing" | "done"; correct: number; total: number; pos: number };
const IC: Record<string, string> = { pl: "🦁", hnl: "🇭🇷", bl: "🥨", la: "💃", sa: "🍕", cl: "⭐" };
const HUE: Record<string, string> = { pl: "270", hnl: "0", bl: "40", la: "20", sa: "150", cl: "215" };

export default function QuizHub() {
  const t = useT();
  const arch = useArchive();
  const [ls, setLs] = useState<L[] | null>(null);
  useEffect(() => {
    const ad = readArchive();
    const c = ad ? null : readCache<L[]>("kviz");
    if (c) setLs(c);
    fetch("/api/kviz" + (ad ? "?date=" + ad : ""), { cache: "no-store" }).then((r) => r.json()).then((j) => { if (j.leagues) { setLs(j.leagues); if (!ad) writeCache("kviz", j.leagues); } }).catch(() => {});
  }, []);
  return (
    <main>
      <h1>{t("quiz.h1a")} <span>{t("quiz.h1b")}</span></h1>
      <p className="sub">{t("quiz.sub")}</p>
      <ArchiveBanner />
      <div className="games">
        {(ls ?? ["pl", "hnl", "bl", "la", "sa", "cl"].map((league) => ({ league, ready: true, state: "new" as const, correct: 0, total: 6, pos: 0 }))).map((g, i) => {
          const label = !g.ready ? t("quiz.soon") : g.state === "done" ? t("quiz.done", { n: g.correct, m: g.total }) : g.state === "playing" ? t("quiz.playing", { n: g.pos, m: g.total }) : t("quiz.new");
          const body = (
            <>
              <span className="gno" aria-hidden>{i + 1}</span>
              <span className="gic">{IC[g.league]}</span>
              <span className="gt">{t(`quiz.l.${g.league}` as Key)}</span>
              <span className="gf"><span className={"st " + (g.ready ? g.state : "new")}>{g.state === "done" ? "✓ " : g.state === "playing" ? "● " : ""}{label}</span></span>
              {g.ready && <span className="go">{t(g.state === "done" ? "hub.view" : g.state === "playing" ? "hub.continue" : "hub.play")} →</span>}
            </>
          );
          return g.ready
            ? <Link key={g.league} href={`/kviz/${g.league}${arch ? "?datum=" + arch : ""}`} className={"gcard" + (g.state === "done" ? " done" : "")} style={{ ["--h" as string]: HUE[g.league], animationDelay: `${i * 60}ms` }}>{body}</Link>
            : <div key={g.league} className="gcard" style={{ ["--h" as string]: HUE[g.league], opacity: 0.55 }}>{body}</div>;
        })}
      </div>
    </main>
  );
}
