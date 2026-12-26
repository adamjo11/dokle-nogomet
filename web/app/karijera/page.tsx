"use client";
import Board from "../Board";
import { shareResult } from "@/lib/share";
import { useArchive, withDate } from "@/lib/archiveClient";
import ArchiveBanner from "../ArchiveBanner";
import { readCache, writeCache } from "@/lib/clientCache";
import PlayerCard from "../PlayerCard";
import { Flag } from "@/lib/flags";
import { useI18n } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";

type GuessView = {
  name: string; country: string; position: string; born: number;
  countryOk: boolean; positionOk: boolean; bornDir: "=" | "up" | "down"; shared: number; correct: boolean;
};
type State = {
  date: string; maxGuesses: number; clubs: (string | null)[]; guesses: GuessView[];
  round?: number; finished: boolean; won: boolean; answer: { name: string; country: string; position: string; born: number } | null;
  streak: number; stats: { players: number; solved: number };
};
type Item = { id: number; name: string; country: string };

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

export default function Karijera() {
  const { t, country: cn, pos: pn } = useI18n();
  const arch = useArchive();
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState("");
  const [text, setText] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [hi, setHi] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [clock, setClock] = useState("");
  const seq = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { if (st) writeCache("karijera", st); }, [st]);

  useEffect(() => {
    const c = readCache<State>("karijera");
    if (c) setSt(c);
    post<{ state: State }>("/api/karijera").then((r) => (r.ok ? setSt(r.data.state) : setErr(t("c.unavailable"))));
  }, []);

  useEffect(() => {
    if (!st?.finished) return;
    setClock(untilMidnight());
    const t = setInterval(() => setClock(untilMidnight()), 1000);
    return () => clearInterval(t);
  }, [st?.finished]);

  // autocomplete s malim zakašnjenjem; stariji odgovori se odbacuju
  useEffect(() => {
    const term = text.trim();
    if (term.length < 2) { setItems([]); return; }
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      const r = await fetch("/api/karijera/search?q=" + encodeURIComponent(term)).then((x) => x.json()).catch(() => null);
      if (mine === seq.current && r?.items) { setItems(r.items); setHi(0); }
    }, 140);
    return () => clearTimeout(t);
  }, [text]);

  const guess = useCallback(async (it: Item) => {
    if (busy || !st || st.finished) return;
    setBusy(true); setErr(""); setOpen(false); setText(""); setItems([]);
    const r = await post<{ state?: State; result?: string; error?: string }>("/api/karijera/guess", { playerId: it.id });
    setBusy(false);
    if (r.data.state) setSt(r.data.state);
    if (r.status === 409 && r.data.result === "duplicate") setErr(t("c.dup"));
    else if (!r.ok && !r.data.state) setErr(r.status === 429 ? t("c.tooMany") : t("c.sendFail"));
    setTimeout(() => input.current?.focus(), 0);
  }, [busy, st]);

  function onKey(e: React.KeyboardEvent) {
    if (!items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => (h + 1) % items.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + items.length) % items.length); }
    else if (e.key === "Enter") { e.preventDefault(); void guess(items[hi]); }
    else if (e.key === "Escape") setOpen(false);
  }

  if (!st) return <main className="narrow"><h1>{t("career.h1a")} <span>{t("career.h1b")}</span></h1><p className="sub">{err || t("c.loading")}</p></main>;

  const used = st.guesses.length;
  const wrong = st.guesses.filter((g) => !g.correct).length;
  const share = `${t("career.share")} ⚽ ${st.won ? `${used}/${st.maxGuesses}` : `X/${st.maxGuesses}`}\n${st.guesses.map((g) => (g.correct ? "🟩" : "🟥")).join("")}${st.streak > 0 ? ` 🔥${st.streak}` : ""}`;
  const shownCount = st.clubs.filter(Boolean).length;

  return (
    <main className="narrow">
      <h1>{t("career.h1a")} <span>{t("career.h1b")}</span></h1>
      <p className="sub">{t("career.sub")}</p>
      <ArchiveBanner />

      <div className="pills">
        {!arch && <span className="pill">🔥 {t("c.streak")} <b>{st.streak}</b></span>}
        <span className="pill">🎯 {t("c.attempt")} <b>{Math.min(used + (st.finished ? 0 : 1), st.maxGuesses)}/{st.maxGuesses}</b></span>
        {!arch && st.stats.players > 0 && <span className="pill">👥 {t("c.solvedToday")} <b>{st.stats.solved}/{st.stats.players}</b></span>}
      </div>

      {st.finished && (
        <div className={"result " + (st.won ? "win" : "lose")} role="status">
          <div className="whistle">{t("c.ft")}</div>
          <div className="emo">{st.won ? "🏆" : "😅"}</div>
          <div className="mut">{st.won ? t("career.won", { n: used }) : t("career.lost")}</div>
          {st.answer && <PlayerCard name={st.answer.name} country={st.answer.country} position={st.answer.position} born={st.answer.born} />}
          <button onClick={() => { void shareResult(share).then((ok) => { if (!ok) return; setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>
            {copied ? t("c.copied") : t("c.copy")}
          </button>
          <p className="mut" style={{ marginBottom: 0 }}>{t("c.newPlayerIn")} <b style={{ fontVariantNumeric: "tabular-nums" }}>{clock}</b></p>
        </div>
      )}

      <div className="card">
        <div className="row">
          <h2 style={{ margin: 0 }}>{t("career.card")}</h2>
          <span className="mut">{t("career.shown", { a: shownCount, b: st.clubs.length })}</span>
        </div>
        <div className="career" aria-label={t("career.aria")}>
          {st.clubs.map((c, i) => (
            <span key={i} style={{ display: "contents" }}>
              {i > 0 && <span className="arrow" aria-hidden>→</span>}
              <span className={"club" + (c ? "" : " lock")} style={c ? { animationDelay: `${i * 40}ms` } : undefined}>
                <small>{i + 1}</small>{c ?? "?"}
              </span>
            </span>
          ))}
        </div>
        <div className="dots" aria-hidden>
          {Array.from({ length: st.maxGuesses }, (_, i) => {
            const g = st.guesses[i];
            return <span key={i} className={"dot" + (g ? (g.correct ? " good" : " bad") : "")} />;
          })}
        </div>
        <p className="mut" style={{ margin: "6px 0 0" }}>
          {st.finished ? t("career.allRevealed") : wrong === 0 ? t("career.first2") : t("career.revealedN", { n: shownCount })}
        </p>

        {!st.finished && (
          <form onSubmit={(e) => { e.preventDefault(); if (items[hi]) void guess(items[hi]); }} style={{ marginTop: 16 }}>
            <div className="ac">
              <input
                ref={input} value={text} autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40}
                placeholder={t("c.typeName")} aria-label={t("c.nameLabel")} role="combobox" aria-expanded={open && items.length > 0} aria-autocomplete="list"
                onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onKey}
              />
              {open && items.length > 0 && (
                <div className="menu" role="listbox">
                  {items.map((it, i) => (
                    <button type="button" key={it.id} role="option" aria-selected={i === hi} className={i === hi ? "hi" : ""}
                      onMouseDown={(e) => e.preventDefault()} onClick={() => void guess(it)}>
                      <span>{it.name}</span><small><Flag country={it.country} />{cn(it.country)}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button disabled={busy || !items[hi]}>{busy ? t("c.checking") : t("c.guess")}</button>
            <p className="mut" style={{ marginBottom: 0 }}>{t("career.hint")}</p>
          </form>
        )}
        {err && <div className="err">{err}</div>}
      </div>

      {st.guesses.length > 0 && (
        <div className="card">
          <h2>{t("career.yours")}</h2>
          <p className="mut" style={{ marginTop: 0 }}>{t("career.legend")}</p>
          {[...st.guesses].reverse().map((g, i) => {
            const diff = g.bornDir;
            return (
              <div className="guess" key={g.name + i}>
                <span className="nm">{g.correct ? "✅ " : ""}{g.name}</span>
                <div className="chips">
                  <span className={"chip" + (g.countryOk ? " ok" : "")}><Flag country={g.country} /> {cn(g.country)}</span>
                  <span className={"chip" + (g.positionOk ? " ok" : "")}>📍 {pn(g.position)}</span>
                  <span className={"chip" + (diff === "=" ? " ok" : "")}>🎂 {g.born}. {diff === "up" ? `↑ ${t("career.later")}` : diff === "down" ? `↓ ${t("career.earlier")}` : ""}</span>
                  <span className={"chip" + (g.shared > 0 ? " near" : "")}>🔗 {t("career.sharedClubs", { n: g.shared })}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {!arch && <Board game="karijera" refresh={`${st.guesses.length}${st.finished}`} />}
    </main>
  );
}
