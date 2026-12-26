"use client";
import { useCallback, useEffect, useState } from "react";
import { shareResult } from "@/lib/share";
import { useArchive, withDate } from "@/lib/archiveClient";
import ArchiveBanner from "../ArchiveBanner";
import Board from "../Board";
import { Flag } from "@/lib/flags";
import { readCache, writeCache } from "@/lib/clientCache";
import PlayerPicker, { type Item } from "../PlayerPicker";
import { useI18n } from "@/lib/i18n";
import { tagDef, tagLabel } from "@/lib/tags";

type Crit = { kind: "club" | "country" | "tag"; value: string };
type State = {
  date: string; started: boolean; secsLeft: number; total: number; rows: Crit[]; cols: Crit[];
  entries: string[][]; score: number; finished: boolean; totals: number[] | null;
};

async function post<T>(url: string, body?: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(withDate(body ?? {})) });
  return { ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as T };
}
function Label({ c }: { c: Crit }) {
  const { country, lang } = useI18n();
  if (c.kind === "tag") return <>{tagDef(c.value)?.icon ?? "🏅"} {tagLabel(c.value, lang)}</>;
  return c.kind === "club" ? <>🛡️ {c.value}</> : <><Flag country={c.value} /> {country(c.value)}</>;
}

export default function Bingo() {
  const { t, country: cn0, lang } = useI18n();
  const arch = useArchive();
  const cn = (v: string) => tagDef(v) ? tagLabel(v, lang) : cn0(v);
  const [st, setSt] = useState<State | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [endAt, setEndAt] = useState(0);
  const [now, setNow] = useState(0);

  const apply = useCallback((s: State) => { setSt(s); if (s.started && !s.finished) setEndAt(Date.now() + s.secsLeft * 1000); }, []);
  useEffect(() => { post<{ state: State }>("/api/bingo").then((r) => (r.ok ? apply(r.data.state) : setErr(t("c.unavailable")))); }, []);
  const running = !!st && st.started && !st.finished;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);
  const left = running ? Math.max(0, Math.ceil((endAt - now) / 1000)) : 0;
  useEffect(() => {
    if (running && now && left === 0) post<{ state: State }>("/api/bingo").then((r) => { if (r.ok) { apply(r.data.state); setSel(null); } });
  }, [left, running, now, apply]);

  async function start() {
    setBusy(true);
    const r = await post<{ state: State }>("/api/bingo/start");
    setBusy(false);
    if (r.ok) { setNow(Date.now()); apply(r.data.state); } else setErr(t("c.unavailable"));
  }

  const pick = useCallback(async (it: Item) => {
    if (busy || sel === null) return;
    setBusy(true); setErr(""); setNote(null);
    const r = await post<{ state?: State; result?: string }>("/api/bingo/guess", { cell: sel, playerId: it.id });
    setBusy(false);
    if (r.data.state) { const ns = r.data.state; setSt(ns); if (ns.finished) setSel(null); }
    const res = r.data.result;
    if (res === "ok") setNote({ ok: true, text: `${it.name} ✓` });
    else if (res === "wrong") setNote({ ok: false, text: t("bingo.wrong", { name: it.name }) });
    else if (res === "used") setNote({ ok: false, text: t("bingo.used") });
    else if (!r.ok && !r.data.state) setErr(r.status === 429 ? t("c.tooMany") : t("c.sendFail"));
  }, [busy, sel, t]);

  async function giveUp() {
    if (!window.confirm(t("bingo.confirmGiveUp"))) return;
    const r = await post<{ state: State }>("/api/bingo/giveup");
    if (r.ok) { setSt(r.data.state); setSel(null); }
  }

  const head = <><h1>{t("bingo.h1a")}<span>{t("bingo.h1b")}</span></h1><ArchiveBanner /></>;
  if (!st) return <main className="narrow">{head}<p className="sub">{err || t("c.loading")}</p></main>;

  if (!st.started && !st.finished) {
    return (
      <main className="narrow">
        {head}
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{t("bingo.introTitle")}</h2>
          <p>{t("bingo.intro1")}</p>
          <p>{t("bingo.intro2")}</p>
          <p>{t("bingo.intro3")}</p>
          <p className="mut">{t("bingo.intro4")}</p>
          <button disabled={busy} onClick={() => void start()}>{t("fin.start")}</button>
          {err && <div className="err">{err}</div>}
        </div>
        {!arch && <Board game="bingo" refresh="intro" />}
      </main>
    );
  }

  const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, "0");
  const share = `${t("bingo.share")} 🎯 ${t("bingo.points", { n: st.score })}\n` + [0, 1, 2].map((r) => [0, 1, 2].map((c) => (st.entries[r * 3 + c].length ? "🟩" : "⬜")).join("")).join("\n");

  return (
    <main className="narrow">
      {head}
      <p className="sub">{t("bingo.sub")}</p>
      <div className="pills">
        <span className="pill">⚽ {t("bingo.score")} <b>{st.score}</b></span>
        {!st.finished && <span className="pill" style={left <= 20 ? { color: "var(--r, #ff4b3e)" } : undefined}>⏱ {t("bingo.time")} <b>{mm}:{ss}</b></span>}
      </div>

      {st.finished && (
        <div className="result win" role="status">
          <div className="whistle">{t("c.ft")}</div>
          <div className="emo">{st.score >= 30 ? "🏆" : st.score >= 12 ? "👏" : "😅"}</div>
          <div className="who">{t("bingo.points", { n: st.score })}</div>
          <div className="mut">{t("bingo.over")}</div>
          <button onClick={() => { void shareResult(share).then((ok) => { if (!ok) return; setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? t("c.copied") : t("c.copy")}</button>
          <p className="mut" style={{ marginBottom: 0 }}>{t("bingo.newGrid")}</p>
        </div>
      )}

      <div className="card">
        <div className="bingo">
          <div />
          {st.cols.map((c, i) => <div key={i} className="bh"><Label c={c} /></div>)}
          {[0, 1, 2].map((r) => (
            <div key={r} style={{ display: "contents" }}>
              <div className="bh side"><Label c={st.rows[r]} /></div>
              {[0, 1, 2].map((c) => {
                const i = r * 3 + c;
                const list = st.entries[i];
                return (
                  <button key={c} type="button" className={"bc" + (list.length ? " done" : "") + (sel === i ? " sel" : "")}
                    disabled={st.finished} onClick={() => { setSel(sel === i ? null : i); setNote(null); }} aria-label={t("bingo.cellAria", { a: cn(st.rows[r].value), b: cn(st.cols[c].value) })}>
                    {list.length ? (
                      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <b style={{ fontSize: 22 }}>{list.length}{st.totals ? <small style={{ fontSize: 12, opacity: .8 }}> {t("bingo.of", { n: st.totals[i] })}</small> : null}</b>
                        <span style={{ fontSize: 11, fontWeight: 600, opacity: .85 }}>{list.slice(-2).join(", ")}</span>
                      </span>
                    ) : st.totals ? <em>{t("bingo.of", { n: st.totals[i] })}</em> : "+"}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {!st.finished && (
          <div style={{ marginTop: 16 }}>
            {sel === null ? (
              <p className="mut" style={{ margin: 0 }}>{t("bingo.pickCell")}</p>
            ) : (
              <>
                <p className="mut" style={{ marginTop: 0 }}>{t("bingo.cell")} <b style={{ color: "var(--fg)" }}>{cn(st.rows[Math.floor(sel / 3)].value)} × {cn(st.cols[sel % 3].value)}</b></p>
                <PlayerPicker key={sel + ":" + st.entries[sel].length} onPick={pick} busy={busy} label={t("bingo.enter")} />
              </>
            )}
            {note && <div className={note.ok ? "last" : "err"} style={{ marginTop: 10 }}>{note.text}</div>}
            {err && <div className="err">{err}</div>}
            <button className="alt" style={{ marginTop: 14 }} onClick={giveUp}>{t("bingo.giveUp")}</button>
          </div>
        )}
      </div>
      {!arch && <Board game="bingo" refresh={`${st.score}${st.finished}`} />}
    </main>
  );
}
