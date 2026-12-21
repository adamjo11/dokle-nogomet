"use client";
import { useEffect, useState } from "react";

type Row = { place: number; name: string; pts: number; me: boolean };
type B = { unit: string; today: { top: Row[]; players: number; mine: Row | null }; week: { top: Row[]; mine: Row | null } };
const MEDAL = ["🥇", "🥈", "🥉"];

// Zasebna ljestvica jedne igre: današnja i tjedna (zbroj zadnjih 7 dana). refresh: promijeni vrijednost da se ponovno učita.
export default function Board({ game, refresh }: { game: "karijera" | "igrac" | "bingo"; refresh: string | number }) {
  const [b, setB] = useState<B | null>(null);
  const [tab, setTab] = useState<"today" | "week">("today");
  useEffect(() => {
    fetch("/api/board/" + game, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j && setB(j)).catch(() => {});
  }, [game, refresh]);
  if (!b) return null;
  const cur = tab === "today" ? b.today : b.week;
  const tied = (r: Row) => (r.place <= 3 ? MEDAL[r.place - 1] : `${r.place}.`);
  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0 }}>Ljestvica</h2>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === "today"} className={tab === "today" ? "on" : ""} onClick={() => setTab("today")}>Danas</button>
          <button role="tab" aria-selected={tab === "week"} className={tab === "week" ? "on" : ""} onClick={() => setTab("week")}>7 dana</button>
        </div>
      </div>
      <p className="mut" style={{ margin: "8px 0 0" }}>
        {tab === "today" ? `Danas je završilo ${b.today.players} ${b.today.players === 1 ? "igrač" : "igrača"}.` : "Zbroj bodova u zadnjih 7 dana."}
      </p>
      {cur.top.length === 0 ? (
        <p className="mut">Još nitko nije završio. Budi prvi!</p>
      ) : (
        <ul className="list">
          {cur.top.map((r) => <li key={r.place + r.name} className={r.me ? "me" : ""}><span>{tied(r)} {r.name}{r.me ? " (ti)" : ""}</span><b>{r.pts} {b.unit}</b></li>)}
          {cur.mine && cur.mine.place > 10 && <li className="me"><span>{cur.mine.place}. {cur.mine.name} (ti)</span><b>{cur.mine.pts} {b.unit}</b></li>}
        </ul>
      )}
      {tab === "today" && <p className="mut" style={{ marginBottom: 0 }}>{b.unit === "polja" ? "Više polja je bolje, pri jednakom broju manje grešaka." : "Bodovi: 6 za pogodak iz prvog pokušaja, do 1 za šesti. Pri jednakom broju odlučuje tko je prije završio."}</p>}
    </div>
  );
}
