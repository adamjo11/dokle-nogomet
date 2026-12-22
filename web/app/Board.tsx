"use client";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";

type Row = { place: number; name: string; pts: number; me: boolean };
type B = { unit: string; today: { top: Row[]; players: number; mine: Row | null }; week: { top: Row[]; mine: Row | null } };
const MEDAL = ["🥇", "🥈", "🥉"];

// Zasebna ljestvica jedne igre: današnja i tjedna (zbroj zadnjih 7 dana). refresh: promijeni vrijednost da se ponovno učita.
export default function Board({ game, refresh }: { game: string; refresh: string | number }) {
  const t = useT();
  const [b, setB] = useState<B | null>(null);
  const [tab, setTab] = useState<"today" | "week">("today");
  useEffect(() => {
    fetch("/api/board/" + game, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j && setB(j)).catch(() => {});
  }, [game, refresh]);
  if (!b) return null;
  const cur = tab === "today" ? b.today : b.week;
  const unit = t(b.unit === "polja" ? "c.cellsUnit" : b.unit === "tocnih" ? "c.correctUnit" : "c.ptsUnit");
  const tied = (r: Row) => (r.place <= 3 ? MEDAL[r.place - 1] : `${r.place}.`);
  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0 }}>{t("board.title")}</h2>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === "today"} className={tab === "today" ? "on" : ""} onClick={() => setTab("today")}>{t("board.today")}</button>
          <button role="tab" aria-selected={tab === "week"} className={tab === "week" ? "on" : ""} onClick={() => setTab("week")}>{t("board.week")}</button>
        </div>
      </div>
      <p className="mut" style={{ margin: "8px 0 0" }}>
        {tab === "today" ? t(b.today.players === 1 ? "board.finishedOne" : "board.finishedMany", { n: b.today.players }) : t("board.weekSum")}
      </p>
      {cur.top.length === 0 ? (
        <p className="mut">{t("board.none")}</p>
      ) : (
        <ul className="list">
          {cur.top.map((r) => <li key={r.place + r.name} className={r.me ? "me" : ""}><span>{tied(r)} {r.name}{r.me ? ` (${t("c.you")})` : ""}</span><b>{r.pts} {unit}</b></li>)}
          {cur.mine && cur.mine.place > 10 && <li className="me"><span>{cur.mine.place}. {cur.mine.name} ({t("c.you")})</span><b>{cur.mine.pts} {unit}</b></li>}
        </ul>
      )}
      {tab === "today" && <p className="mut" style={{ marginBottom: 0 }}>{t(b.unit === "polja" ? "board.ruleCells" : b.unit === "tocnih" ? "board.ruleQuiz" : "board.rulePts")}</p>}
    </div>
  );
}
