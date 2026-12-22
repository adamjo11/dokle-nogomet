"use client";
import { useCallback, useEffect, useState } from "react";
import Board from "../Board";
import { Flag } from "@/lib/flags";
import { readCache, writeCache } from "@/lib/clientCache";
import NewRound from "../NewRound";
import PlayerPicker, { type Item } from "../PlayerPicker";
import { useI18n } from "@/lib/i18n";

type Crit = { kind: "club" | "country"; value: string };
type State = {
  round?: number; date: string; rows: Crit[]; cols: Crit[]; maxMistakes: number; mistakes: number;
  cells: ({ name: string } | null)[]; filled: number; finished: boolean; reveal: (string | null)[] | null;
};

async function post<T>(url: string, body?: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return { ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as T };
}
function Label({ c }: { c: Crit }) {
  const { country } = useI18n();
  return c.kind === "club" ? <>🛡️ {c.value}</> : <><Flag country={c.value} /> {country(c.value)}</>;
}

export default function Bingo() {
  const { t, country: cn } = useI18n();
  const [st, setSt] = useState<State | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => { if (st) writeCache("bingo", st); }, [st]);

  useEffect(() => {
    const c = readCache<State>("bingo");
    if (c) setSt(c);
    post<{ state: State }>("/api/bingo").then((r) => (r.ok ? setSt(r.data.state) : setErr(t("c.unavailable"))));
  }, []);

  const pick = useCallback(async (it: Item) => {
    if (busy || sel === null) return;
    setBusy(true); setErr(""); setNote(null);
    const r = await post<{ state?: State; result?: string }>("/api/bingo/guess", { cell: sel, playerId: it.id });
    setBusy(false);
    if (r.data.state) setSt(r.data.state);
    const res = r.data.result;
    if (res === "ok") { setNote({ ok: true, text: `${it.name} ✓` }); setSel(null); }
    else if (res === "wrong") setNote({ ok: false, text: t("bingo.wrong", { name: it.name }) });
    else if (res === "used") setNote({ ok: false, text: t("bingo.used") });
    else if (!r.ok && !r.data.state) setErr(r.status === 429 ? t("c.tooMany") : t("c.sendFail"));
  }, [busy, sel, t]);

  async function giveUp() {
    if (!window.confirm(t("bingo.confirmGiveUp"))) return;
    const r = await post<{ state: State }>("/api/bingo/giveup");
    if (r.ok) { setSt(r.data.state); setSel(null); }
  }

  if (!st) return <main className="narrow"><h1>{t("bingo.h1a")} <span>{t("bingo.h1b")}</span></h1><p className="sub">{err || t("c.loading")}</p></main>;

  const left = st.maxMistakes - st.mistakes;
  const win = st.filled === 9;
  const share = `${t("bingo.share")} 🎯 ${st.filled}/9\n` + [0, 1, 2].map((r) => [0, 1, 2].map((c) => (st.cells[r * 3 + c] ? "🟩" : "⬜")).join("")).join("\n") + `\n${t("bingo.mistakes")}: ${st.mistakes}/${st.maxMistakes}`;

  return (
    <main className="narrow">
      <h1>{t("bingo.h1a")} <span>{t("bingo.h1b")}</span></h1>
      <p className="sub">{t("bingo.sub", { n: st.maxMistakes })}</p>
      <div className="pills">
        <span className="pill">⚽ {t("bingo.filled")} <b>{st.filled}/9</b></span>
        <span className="pill">🟨 {t("bingo.lives")} <b>{Math.max(left, 0)}</b></span>
      </div>
      <NewRound round={st.round} onNew={async () => { const r = await post<{ state: State }>("/api/bingo", { fresh: true }); if (r.ok) setSt(r.data.state); }} />

      {st.finished && (
        <div className={"result " + (win ? "win" : "lose")} role="status">
          <div className="whistle">{t("c.ft")}</div>
          <div className="emo">{win ? "🏆" : st.filled >= 5 ? "👏" : "😅"}</div>
          <div className="who">{t("bingo.fields", { n: st.filled })}</div>
          <div className="mut">{win ? t("bingo.fullWin") : t("bingo.over")}</div>
          <button onClick={() => { void navigator.clipboard?.writeText(share).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? t("c.copied") : t("c.copy")}</button>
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
                const cell = st.cells[i];
                const rv = st.reveal?.[i];
                return (
                  <button key={c} type="button" className={"bc" + (cell ? " done" : "") + (sel === i ? " sel" : "") + (st.finished && !cell ? " miss" : "")}
                    disabled={!!cell || st.finished} onClick={() => { setSel(sel === i ? null : i); setNote(null); }} aria-label={t("bingo.cellAria", { a: st.rows[r].kind === "country" ? cn(st.rows[r].value) : st.rows[r].value, b: st.cols[c].kind === "country" ? cn(st.cols[c].value) : st.cols[c].value })}>
                    {cell ? cell.name : rv ? <em>{rv}</em> : "+"}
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
                <p className="mut" style={{ marginTop: 0 }}>{t("bingo.cell")} <b style={{ color: "var(--fg)" }}>{st.rows[Math.floor(sel / 3)].kind === "country" ? cn(st.rows[Math.floor(sel / 3)].value) : st.rows[Math.floor(sel / 3)].value} × {st.cols[sel % 3].kind === "country" ? cn(st.cols[sel % 3].value) : st.cols[sel % 3].value}</b></p>
                <PlayerPicker key={sel} onPick={pick} busy={busy} label={t("bingo.enter")} />
              </>
            )}
            {note && <div className={note.ok ? "last" : "err"} style={{ marginTop: 10 }}>{note.text}</div>}
            {err && <div className="err">{err}</div>}
            <button className="alt" style={{ marginTop: 14 }} onClick={giveUp}>{t("bingo.giveUp")}</button>
          </div>
        )}
      </div>
      <Board game="bingo" refresh={`${st.filled}${st.finished}`} />
    </main>
  );
}
