"use client";
import { useCallback, useEffect, useState } from "react";
import Board from "../Board";
import PlayerCard from "../PlayerCard";
import { Flag } from "@/lib/flags";
import { readCache, writeCache } from "@/lib/clientCache";
import NewRound from "../NewRound";
import PlayerPicker, { type Item } from "../PlayerPicker";

type State = {
  date: string; maxGuesses: number; clues: ({ label: string; value: string } | null)[];
  guesses: { name: string; correct: boolean }[]; finished: boolean; won: boolean;
  answer: { name: string; country: string; position: string; born: number; clubs: string[] } | null;
  streak: number; round?: number; stats: { players: number; solved: number };
};

async function post<T>(url: string, body?: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return { ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as T };
}
function untilMidnight() {
  const z = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Zagreb" }));
  const n = new Date(z); n.setHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((n.getTime() - z.getTime()) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function Igrac() {
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [clock, setClock] = useState("");

  useEffect(() => { if (st) writeCache("igrac", st); }, [st]);

  useEffect(() => {
    const c = readCache<State>("igrac");
    if (c) setSt(c);
    post<{ state: State }>("/api/igrac").then((r) => (r.ok ? setSt(r.data.state) : setErr("Igra trenutno nije dostupna. Pokušaj ponovno kasnije.")));
  }, []);
  useEffect(() => {
    if (!st?.finished) return;
    setClock(untilMidnight());
    const t = setInterval(() => setClock(untilMidnight()), 1000);
    return () => clearInterval(t);
  }, [st?.finished]);

  const guess = useCallback(async (it: Item) => {
    if (busy) return;
    setBusy(true); setErr("");
    const r = await post<{ state?: State; result?: string }>("/api/igrac/guess", { playerId: it.id });
    setBusy(false);
    if (r.data.state) setSt(r.data.state);
    if (r.status === 409 && r.data.result === "duplicate") setErr("Taj igrač je već pogođen.");
    else if (!r.ok && !r.data.state) setErr(r.status === 429 ? "Previše zahtjeva, pričekaj trenutak." : "Slanje nije uspjelo, pokušaj ponovno.");
  }, [busy]);

  if (!st) return <main className="narrow"><h1>Pogodi <span>igrača</span></h1><p className="sub">{err || "Učitavam…"}</p></main>;

  const used = st.guesses.length;
  const shown = st.clues.filter(Boolean).length;
  const share = `Pogodi igrača 🕵️ ${st.won ? `${used}/${st.maxGuesses}` : `X/${st.maxGuesses}`}\n${st.guesses.map((g) => (g.correct ? "🟩" : "🟥")).join("")}${st.streak > 0 ? ` 🔥${st.streak}` : ""}`;

  return (
    <main className="narrow">
      <h1>Pogodi <span>igrača</span></h1>
      <p className="sub">Tajni nogometaš dana. Počinješ s dva traga, a svaki promašaj otkriva novi. Imaš 6 pokušaja.</p>
      <div className="pills">
        <span className="pill">🔥 Serija <b>{st.streak}</b></span>
        <span className="pill">🎯 Pokušaj <b>{Math.min(used + (st.finished ? 0 : 1), st.maxGuesses)}/{st.maxGuesses}</b></span>
        {st.stats.players > 0 && <span className="pill">👥 Danas pogodilo <b>{st.stats.solved}/{st.stats.players}</b></span>}
      </div>
      <NewRound round={st.round} onNew={async () => { const r = await post<{ state: State }>("/api/igrac", { fresh: true }); if (r.ok) setSt(r.data.state); }} />

      {st.finished && st.answer && (
        <div className={"result " + (st.won ? "win" : "lose")} role="status">
          <div className="emo">{st.won ? "🏆" : "😅"}</div>
          <div className="mut">{st.won ? `Pogođeno u ${used}. pokušaju` : "Nije ovaj put. Traženi igrač je bio"}</div>
          <PlayerCard name={st.answer.name} country={st.answer.country} position={st.answer.position} born={st.answer.born} clubs={st.answer.clubs} />
          <button onClick={() => { void navigator.clipboard?.writeText(share).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? "Kopirano ✓" : "Kopiraj rezultat"}</button>
          <p className="mut" style={{ marginBottom: 0 }}>Novi igrač za <b style={{ fontVariantNumeric: "tabular-nums" }}>{clock}</b></p>
        </div>
      )}

      <div className="card">
        <div className="row"><h2 style={{ margin: 0 }}>Tragovi</h2><span className="mut">{shown} od {st.clues.length}</span></div>
        <div className="clues">
          {st.clues.map((c, i) => (
            <div key={i} className={"clue" + (c ? "" : " lock")} style={c ? { animationDelay: `${i * 40}ms` } : undefined}>
              <span className="k">{c ? c.label : `Trag ${i + 1}`}</span>
              <span className="v">{c ? (c.label === "Država" ? <><Flag country={c.value} /> {c.value}</> : c.value) : "🔒"}</span>
            </div>
          ))}
        </div>
        <div className="dots" aria-hidden>
          {Array.from({ length: st.maxGuesses }, (_, i) => {
            const g = st.guesses[i];
            return <span key={i} className={"dot" + (g ? (g.correct ? " good" : " bad") : "")} />;
          })}
        </div>
        {!st.finished && (
          <div style={{ marginTop: 16 }}>
            <PlayerPicker onPick={guess} busy={busy} />
            <p className="mut" style={{ marginBottom: 0 }}>Odaberi igrača s popisa.</p>
          </div>
        )}
        {err && <div className="err">{err}</div>}
      </div>

      {st.guesses.length > 0 && (
        <div className="card">
          <h2>Tvoji pokušaji</h2>
          <ul className="list">
            {[...st.guesses].reverse().map((g, i) => <li key={g.name + i} className={g.correct ? "me" : ""}><span>{g.correct ? "✅" : "❌"} {g.name}</span></li>)}
          </ul>
        </div>
      )}
      <Board game="igrac" refresh={`${st.guesses.length}${st.finished}`} />
    </main>
  );
}
