"use client";
import { useCallback, useEffect, useState } from "react";
import { shareResult } from "@/lib/share";
import { useArchive, withDate } from "@/lib/archiveClient";
import ArchiveBanner from "../ArchiveBanner";
import Board from "../Board";
import PlayerCard from "../PlayerCard";
import { Flag } from "@/lib/flags";
import { useI18n } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/hr";
import { readCache, writeCache } from "@/lib/clientCache";
import PlayerPicker, { type Item } from "../PlayerPicker";

type State = {
  date: string; maxGuesses: number; clues: ({ label: string; value: string } | null)[];
  guesses: { name: string; correct: boolean }[]; finished: boolean; won: boolean;
  answer: { name: string; country: string; position: string; born: number; clubs: string[] } | null;
  streak: number; round?: number; stats: { players: number; solved: number };
};

async function post<T>(url: string, body?: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(withDate(body ?? {})) });
  return { ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as T };
}
function untilMidnight() {
  const z = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Zagreb" }));
  const n = new Date(z); n.setHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((n.getTime() - z.getTime()) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function Igrac() {
  const { t, country: cn, pos: pn } = useI18n();
  const arch = useArchive();
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [clock, setClock] = useState("");

  useEffect(() => { if (st) writeCache("igrac", st); }, [st]);

  useEffect(() => {
    const c = readCache<State>("igrac");
    if (c) setSt(c);
    post<{ state: State }>("/api/igrac").then((r) => (r.ok ? setSt(r.data.state) : setErr(t("c.unavailable"))));
  }, []);
  useEffect(() => {
    if (!st?.finished) return;
    setClock(untilMidnight());
    const iv = setInterval(() => setClock(untilMidnight()), 1000);
    return () => clearInterval(iv);
  }, [st?.finished]);

  const guess = useCallback(async (it: Item) => {
    if (busy) return;
    setBusy(true); setErr("");
    const r = await post<{ state?: State; result?: string }>("/api/igrac/guess", { playerId: it.id });
    setBusy(false);
    if (r.data.state) setSt(r.data.state);
    if (r.status === 409 && r.data.result === "duplicate") setErr(t("c.dup"));
    else if (!r.ok && !r.data.state) setErr(r.status === 429 ? t("c.tooMany") : t("c.sendFail"));
  }, [busy, t]);

  if (!st) return <main className="narrow"><h1>{t("player.h1a")} <span>{t("player.h1b")}</span></h1><p className="sub">{err || t("c.loading")}</p></main>;

  const CLUEKEY: Record<string, Key> = { pos: "clue.pos", country: "clue.country", born: "clue.born", first: "clue.first", last: "clue.last", initials: "clue.initials" };
  const clueValue = (c: { label: string; value: string }) => {
    if (c.label === "pos") { const [p, n] = c.value.split("|"); return t("clue.posVal", { pos: pn(p), n: n ?? "" }); }
    if (c.label === "country") return <><Flag country={c.value} /> {cn(c.value)}</>;
    return c.value;
  };
  const used = st.guesses.length;
  const shown = st.clues.filter(Boolean).length;
  const share = `${t("player.share")} 🕵️ ${st.won ? `${used}/${st.maxGuesses}` : `X/${st.maxGuesses}`}\n${st.guesses.map((g) => (g.correct ? "🟩" : "🟥")).join("")}${st.streak > 0 ? ` 🔥${st.streak}` : ""}`;

  return (
    <main className="narrow">
      <h1>{t("player.h1a")} <span>{t("player.h1b")}</span></h1>
      <p className="sub">{t("player.sub")}</p>
      <ArchiveBanner />
      <div className="pills">
        {!arch && <span className="pill">🔥 {t("c.streak")} <b>{st.streak}</b></span>}
        <span className="pill">🎯 {t("c.attempt")} <b>{Math.min(used + (st.finished ? 0 : 1), st.maxGuesses)}/{st.maxGuesses}</b></span>
        {!arch && st.stats.players > 0 && <span className="pill">👥 {t("c.solvedToday")} <b>{st.stats.solved}/{st.stats.players}</b></span>}
      </div>

      {st.finished && st.answer && (
        <div className={"result " + (st.won ? "win" : "lose")} role="status">
          <div className="whistle">{t("c.ft")}</div>
          <div className="emo">{st.won ? "🏆" : "😅"}</div>
          <div className="mut">{st.won ? t("career.won", { n: used }) : t("career.lost")}</div>
          <PlayerCard name={st.answer.name} country={st.answer.country} position={st.answer.position} born={st.answer.born} clubs={st.answer.clubs} />
          <button onClick={() => { void shareResult(share).then((ok) => { if (!ok) return; setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? t("c.copied") : t("c.copy")}</button>
          <p className="mut" style={{ marginBottom: 0 }}>{t("c.newPlayerIn")} <b style={{ fontVariantNumeric: "tabular-nums" }}>{clock}</b></p>
        </div>
      )}

      <div className="card">
        <div className="row"><h2 style={{ margin: 0 }}>{t("player.clues")}</h2><span className="mut">{t("player.of", { a: shown, b: st.clues.length })}</span></div>
        <div className="clues">
          {st.clues.map((c, i) => (
            <div key={i} className={"clue" + (c ? "" : " lock")} style={c ? { animationDelay: `${i * 40}ms` } : undefined}>
              <span className="k">{c ? (c.label in CLUEKEY ? t(CLUEKEY[c.label]) : c.label) : t("player.clueN", { n: i + 1 })}</span>
              <span className="v">{c ? clueValue(c) : "🔒"}</span>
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
            <p className="mut" style={{ marginBottom: 0 }}>{t("c.pickList")}</p>
          </div>
        )}
        {err && <div className="err">{err}</div>}
      </div>

      {st.guesses.length > 0 && (
        <div className="card">
          <h2>{t("player.yours")}</h2>
          <ul className="list">
            {[...st.guesses].reverse().map((g, i) => <li key={g.name + i} className={g.correct ? "me" : ""}><span>{g.correct ? "✅" : "❌"} {g.name}</span></li>)}
          </ul>
        </div>
      )}
      {!arch && <Board game="igrac" refresh={`${st.guesses.length}${st.finished}`} />}
    </main>
  );
}
