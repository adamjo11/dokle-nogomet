"use client";
import { useT } from "@/lib/i18n";
import { shareResult } from "@/lib/share";
import GoogleButton from "../GoogleButton";
import type { Key } from "@/lib/i18n/hr";
import { stepSound, levelSound, championsSound, soundOn, setSound } from "@/lib/sound";
import Pyramid, { levelOf } from "./Pyramid";
import { useCallback, useEffect, useRef, useState } from "react";

type LogItem = { pos: number; category: string; input: string | null; status: string; km: number; answer: string | null };
type State = {
  pos: number; total: number; category: string | null; secondsLeft: number; finished: boolean; waiting?: boolean;
  totalKm: number; goalKm: number; secondsPerQ: number; streak: number; log: LogItem[];
};
const TIER_PTS: [number, string][] = [[20, "centrsut"], [40, "pas"], [80, "progresivan"], [120, "sansa"], [160, "asistencija"], [200, "gol"], [300, "hattrick"]];
type Result = { pos?: number; status: string; km: number; answer: string | null; transport: string; totalKm: number; mult?: number };
type Board = { top: { place: number; name: string; km: number; me: boolean }[]; players: number; mine: { place: number; total_km: number } | null };
type PointsRow = { id: string; display: string; km: number; percent: number; hits: number; mine: boolean };
type PointsCat = { category: string; mine: { input: string | null; status: string; km: number } | null; top: PointsRow[]; total: number };
type League = { code: string; name: string; members: number; today: { place: number; name: string; km: number }[] };

import { STATIONS } from "./Pyramid";
const ICON: Record<string, string> = { centrsut: "🌀", pas: "👟", progresivan: "↗️", sansa: "🎯", asistencija: "🅰️", gol: "⚽", hattrick: "🎩", stoji: "⏸️" };

function tier(km: number, goal: number): Key {
  return STATIONS[levelOf(km, goal)];
}

function describe(r: Result, t: (k: Key, v?: Record<string, string | number>) => string) {
  switch (r.status) {
    case "matched": return `${ICON[r.transport] ?? ""} ${t(`fin.t.${r.transport}` as Key)} · ${t("fin.matched", { answer: r.answer ?? "", km: r.km })}${r.mult && r.mult > 1 ? ` · ⚡ ${t("fin.fast")}` : r.mult && r.mult < 1 ? ` · 🐢 ${t("fin.slow")}` : ""}`;
    case "unlisted": return t("fin.unlisted");
    case "pending": return t("fin.pending");
    case "late": return t("fin.late");
    case "empty": return t("fin.empty");
    default: return t("fin.rejected");
  }
}

async function api<T>(url: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const r = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as T };
}

export default function Home() {
  const t = useT();
  const [state, setState] = useState<State | null>(null);
  const [name, setName] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [notice, setNotice] = useState("");
  const [answer, setAnswer] = useState("");
  const [left, setLeft] = useState(0);
  const [last, setLast] = useState<Result | null>(null);
  const [prep, setPrep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState<{ text: string; reported: boolean } | null>(null);
  const [suggest, setSuggest] = useState<{ id: string; display: string; text: string } | null>(null);
  const [intro, setIntro] = useState<{ total: number; secondsPerQ: number; goalKm: number } | null>(null);
  const [levelMsg, setLevelMsg] = useState<number | null>(null);
  const [sound, setSnd] = useState(true);
  useEffect(() => setSnd(soundOn()), []);
  const deadline = useRef(0);
  const posRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const apply = useCallback((s: State) => {
    setState(s);
    posRef.current = s.pos;
    deadline.current = Date.now() + s.secondsLeft * 1000;
    setLeft(Math.min(s.secondsPerQ, s.secondsLeft));
    setPrep(Math.max(0, s.secondsLeft - s.secondsPerQ));
    setAnswer("");
    setRetry(null);
  }, []);

  useEffect(() => {
    const a = new URLSearchParams(window.location.search).get("auth");
    if (a) {
      const m: Record<string, Key> = { ok: "auth.ok", cancelled: "auth.cancelled", unverified: "auth.unverified", unavailable: "auth.unavailable", failed: "auth.failed" };
      setNotice(m[a] ? t(m[a]) : "");
      window.history.replaceState(null, "", window.location.pathname);
    }
    api<{ me: { display_name: string; signedIn: boolean }; googleEnabled: boolean; state: State | null; info: { total: number; secondsPerQ: number; goalKm: number } }>("/api/play/start", { peek: true }).then((r) => {
      if (!r.ok) { setError(t("c.unavailable")); return; }
      setName(r.data.me.display_name);
      setSignedIn(r.data.me.signedIn);
      setGoogleEnabled(r.data.googleEnabled);
      if (r.data.state) apply(r.data.state); else setIntro(r.data.info);
    });
  }, [apply]); // eslint-disable-line react-hooks/exhaustive-deps

  const begin = useCallback(async () => {
    setBusy(true);
    const r = await api<{ state: State }>("/api/play/start", {});
    setBusy(false);
    if (r.ok) { setIntro(null); apply(r.data.state); setTimeout(() => inputRef.current?.focus(), 0); } else setError(t("c.unavailable"));
  }, [apply, t]);

  const reportText = useCallback(async (text: string) => {
    const r = await api<{ result?: string }>("/api/play/report", { text });
    if (r.ok) setRetry((x) => (x && x.text === text ? { ...x, reported: true } : x)); else setError(t("c.sendFail"));
  }, [t]);

  const report = useCallback(async (pos: number) => {
    const r = await api<{ result?: string; state?: State }>("/api/play/report", { pos });
    if (r.ok && r.data.state) {
      const st = r.data.state;
      setState((prev) => (prev ? { ...prev, log: st.log, totalKm: st.totalKm } : prev));
      setLast((l) => (l && l.pos === pos ? { ...l, status: r.data.result === "approved" ? "matched" : r.data.result === "rejected" ? "rejected" : "pending" } : l));
    } else setError(t("c.sendFail"));
  }, [t]);

  const submit = useCallback(async (text: string, opt?: { force?: boolean; noSuggest?: boolean; answerId?: string }) => {
    if (busy || !state || state.finished) return;
    setBusy(true); setError("");
    const r = await api<{ result?: Result; state?: State; suggest?: { id: string; display: string }; retry?: { text: string }; error?: string }>("/api/play/answer", { pos: posRef.current, answer: text, ...opt });
    setBusy(false);
    if (r.ok && r.data.suggest) { setSuggest({ ...r.data.suggest, text }); return; }
    setSuggest(null);
    if (r.ok && r.data.retry) { setRetry({ text: r.data.retry.text, reported: false }); setAnswer(""); setTimeout(() => inputRef.current?.focus(), 0); return; }
    if (r.ok && r.data.result && r.data.state) {
      const before = levelOf(state.totalKm, state.goalKm), after = levelOf(r.data.state.totalKm, r.data.state.goalKm);
      stepSound(r.data.result.km > 0 ? r.data.result.transport : "stoji");
      const won = after >= 6 && before < 6;
      if (won) { setLevelMsg(after); setTimeout(() => championsSound(), 1200); setTimeout(() => setLevelMsg(null), 9000); }
      else if (after > before) { setLevelMsg(after); setTimeout(() => levelSound(after), 450); setTimeout(() => setLevelMsg(null), 4500); }
      setLast(r.data.result);
      apply(r.data.state);
      setTimeout(() => inputRef.current?.focus(), 0);
    } else if (r.status === 409 && r.data.state) {
      apply(r.data.state);
    } else {
      setError(r.status === 429 ? t("c.tooMany") : t("c.sendFail"));
    }
  }, [busy, state, apply, t]);

  useEffect(() => { if (prep === 0 && state && !state.finished && !state.waiting) inputRef.current?.focus(); }, [prep, state?.pos, state?.waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  const goNext = useCallback(async () => {
    if (busy) return;
    setBusy(true); setError("");
    const r = await api<{ state?: State }>("/api/play/next", {});
    setBusy(false);
    if (r.ok && r.data.state) { setLast(null); apply(r.data.state); setTimeout(() => inputRef.current?.focus(), 0); }
    else setError(t("c.sendFail"));
  }, [busy, apply, t]);

  useEffect(() => {
    if (!state || state.finished || state.waiting) return;
    const t = setInterval(() => {
      const sec = state.secondsPerQ;
      const s = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setPrep(Math.max(0, s - sec));
      setLeft(Math.min(sec, s));
      if (s <= 0) { clearInterval(t); void submit(inputRef.current?.value ?? "", { force: true }); }
    }, 250);
    return () => clearInterval(t);
  }, [state, submit]);

  if (!state && intro) return (
    <main>
      <h1>{t("fin.h1a")} <span>{t("fin.h1b")}</span></h1>
      <div className="card">
        <h2>{t("fin.introTitle")}</h2>
        <p>{t("fin.intro1", { n: intro.total, s: intro.secondsPerQ })}</p>
        <p>{t("fin.intro2")}</p>
        <ul className="list">
          {TIER_PTS.map(([km, k]) => <li key={k}><span>{ICON[k]} {t(`fin.t.${k}` as Key)}</span><b>{km}</b></li>)}
        </ul>
        <p>{t("fin.intro3")}</p>
        <p>{t("fin.intro4", { goal: intro.goalKm, final: Math.round(intro.goalKm * 1150 / 1300) })}</p>
        <p className="mut">{t("fin.intro5")}</p>
        <button disabled={busy} onClick={() => void begin()}>{t("fin.start")}</button>
        {error && <div className="err">{error}</div>}
      </div>
    </main>
  );

  if (!state) return <main><h1>{t("fin.h1a")} <span>{t("fin.h1b")}</span> ⚽</h1><p className="sub">{error || t("c.loading")}</p></main>;

  async function deleteAccount() {
    if (!window.confirm(t("c.confirmDelete"))) return;
    const r = await api("/api/me/delete", { confirm: true });
    if (r.ok) window.location.reload(); else setError(t("c.deleteFail"));
  }

  async function logout() {
    await api("/api/auth/logout", {});
    window.location.reload();
  }


  return (
    <main>
      <h1>{t("fin.h1a")} <span>{t("fin.h1b")}</span></h1>
      <p className="sub">{t("fin.sub", { n: state.total })}</p>

      {notice && <div className="last" role="status">{notice}</div>}
      {(signedIn || googleEnabled) && (
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="mut">{signedIn ? <>{t("fin.loggedAs")} <b>{name}</b></> : t("c.guestPlay")}</span>
          {signedIn ? (
            <button className="small alt" onClick={logout}>{t("c.logout")}</button>
          ) : (
            <GoogleButton />
          )}
        </div>
      )}

      <div className="cols">
      <div className="card">
        <div className="row" style={{ marginBottom: 6 }}>
          <h2 style={{ margin: 0 }}>{t("fin.pyr")}</h2>
          <button type="button" className="small alt" onClick={() => { const n = !sound; setSound(n); setSnd(n); if (n) stepSound("pas"); }} aria-pressed={sound} aria-label={t("fin.sound")}>{sound ? "🔊" : "🔇"} {t("fin.sound")}</button>
        </div>
        <Pyramid km={state.totalKm} goal={state.goalKm} />
        {levelMsg !== null && <div className="lvlup" role="status">🏆 {t("fin.lvl", { tier: t(STATIONS[levelMsg]) })}</div>}
        <div className="row" style={{ marginTop: 8 }}>
          <b>{t("fin.steps", { a: Math.min(state.totalKm, state.goalKm), b: state.goalKm })}</b>
          <span className="mut">{t(tier(state.totalKm, state.goalKm))}{state.streak > 0 ? ` · 🔥 ${state.streak}` : ""}</span>
        </div>
        <details className="legend">
          <summary>{t("fin.legend")}</summary>
          <ul className="list">
            {TIER_PTS.map(([km, k]) => <li key={k}><span>{ICON[k]} {t(`fin.t.${k}` as Key)}</span><b>{km}</b></li>)}
          </ul>
          <p className="mut">⚡ {t("fin.speed")}</p>
          <p className="mut" style={{ marginBottom: 0 }}>{t("fin.goal", { n: state.goalKm })}</p>
        </details>
      </div>

      {!state.finished && state.waiting ? (() => {
        const l = state.log[state.log.length - 1];
        const shown = l ? (l.answer ?? l.input) : null;
        return (
          <div className="card">
            <div className="row"><span className="mut">{t("fin.answeredN", { a: state.pos - 1, b: state.total })}</span></div>
            {l && <div className="cat" style={{ fontSize: 18 }}>{l.category}</div>}
            <p className="big" style={{ margin: "4px 0" }}>{shown || "—"} <span style={{ color: "var(--b)" }}>+{l?.km ?? 0}</span></p>
            {last && last.pos === l?.pos && <p className="last" style={{ marginTop: 6 }}><b>{describe(last, t)}</b></p>}
            {l?.status === "unlisted" && <p><button type="button" className="small alt" onClick={() => void report(l.pos)}>{t("fin.report")}</button></p>}
            {l?.status === "pending" && <p className="mut">{t("fin.pending")}</p>}
            <button autoFocus disabled={busy} onClick={() => void goNext()}>{t("fin.next")}</button>
            {error && <div className="err">{error}</div>}
          </div>
        );
      })() : !state.finished ? (
        <div className="card">
          <div className="row"><span className="mut">{t("fin.question", { a: state.pos, b: state.total })}</span><span className="timer" aria-live="off">{prep > 0 ? state.secondsPerQ : left}</span></div>
          <div className="cat">{state.category}</div>
          {prep > 0 && <div className="last" role="status">⏳ {t("fin.prep", { n: prep })}</div>}
          <div className="bar"><i style={{ width: `${(left / state.secondsPerQ) * 100}%` }} /></div>
          {last && (
            <div className="last">{t("fin.previous")} <b>{describe(last, t)}</b>
              {last.status === "unlisted" && last.pos !== undefined && (
                <div><button type="button" className="small alt" onClick={() => void report(last.pos as number)}>{t("fin.report")}</button></div>
              )}
            </div>
          )}
          {retry && (
            <div className="err" role="status" style={{ marginBottom: 12 }}>
              {t("fin.retry", { a: retry.text })}
              <div style={{ marginTop: 8 }}>
                {retry.reported
                  ? <b>{t("fin.reported")}</b>
                  : <button type="button" className="small alt" onClick={() => void reportText(retry.text)}>{t("fin.report")}</button>}
              </div>
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); void submit(answer); }}>
            <input ref={inputRef} disabled={prep > 0} value={answer} onChange={(e) => { setAnswer(e.target.value); setSuggest(null); }} placeholder={t("fin.answerPh")} aria-label={t("fin.answerAria")} autoComplete="off" autoCapitalize="none" maxLength={80} autoFocus />
            {suggest ? (
              <div className="suggest" role="alertdialog">
                <p>{t("fin.didYouMean")} <b>{suggest.display}</b>?</p>
                <div className="sg-btns">
                  <button type="button" disabled={busy} onClick={() => void submit(suggest.display, { answerId: suggest.id })}>{t("fin.yes")}</button>
                  <button type="button" className="alt" disabled={busy} onClick={() => void submit(suggest.text, { noSuggest: true })}>{t("fin.no")}</button>
                </div>
                <button type="button" className="linklike" onClick={() => { setSuggest(null); setTimeout(() => inputRef.current?.focus(), 0); }}>{t("fin.edit")}</button>
              </div>
            ) : (
              <button disabled={busy || prep > 0}>{state.pos === state.total ? t("fin.finish") : t("fin.confirm")}</button>
            )}
          </form>
          {error && <div className="err">{error}</div>}
        </div>
      ) : (
        <End state={state} name={name} setName={setName} report={report} nudge={!signedIn && googleEnabled} />
      )}
      <Leagues />
      </div>
      <p className="mut fine">
        <a href="/privatnost">{t("c.privacy")}</a> · <button className="linklike" onClick={deleteAccount}>{t("c.deleteAcc")}</button>
      </p>
    </main>
  );
}

function End({ state, name, setName, report, nudge }: { state: State; name: string; setName: (n: string) => void; report: (pos: number) => Promise<void>; nudge?: boolean }) {
  const t = useT();
  const [board, setBoard] = useState<Board | null>(null);
  const [copied, setCopied] = useState(false);
  const [edit, setEdit] = useState(name);
  const [msg, setMsg] = useState("");

  const load = useCallback(() => { api<Board>("/api/leaderboard").then((r) => r.ok && setBoard(r.data)); }, []);
  useEffect(load, [load]);

  const reached = state.totalKm >= state.goalKm;
  const finalKm = Math.round(state.goalKm * 1150 / 1300);
  const share = `${t("fin.share")} ⚽ ${t("fin.steps", { a: Math.min(state.totalKm, state.goalKm), b: state.goalKm })} – ${t(tier(state.totalKm, state.goalKm))}${state.streak > 0 ? ` 🔥${state.streak}` : ""}`;

  async function rename() {
    const r = await api<{ name?: string; error?: string }>("/api/me", { name: edit });
    if (r.ok && r.data.name) { setName(r.data.name); setMsg(t("fin.nameSaved")); load(); } else setMsg(r.data.error ?? t("c.failed"));
  }

  return (
    <>
      <div className="card">
        <div className="whistle">{t("c.ft")}</div>
        <p className="mut" style={{ margin: 0 }}>{t("fin.resultToday")}</p>
        <p className="big">{t("fin.resultKm", { n: state.totalKm })}</p>
        <p>{reached ? t("fin.reached") : state.totalKm >= finalKm ? t("fin.final", { n: state.goalKm - state.totalKm }) : t("fin.remaining", { n: finalKm - state.totalKm, tier: t(tier(state.totalKm, state.goalKm)) })}</p>
        <Answers log={state.log} report={report} />
        <button onClick={() => { void shareResult(share).then((ok) => ok && setCopied(true)); }}>{copied ? t("c.copied") : t("c.copy")}</button>
        <p className="mut" style={{ marginTop: 12 }}>{t("fin.newQ")}</p>
      </div>

      {nudge && (
        <div className="card nudge">
          <p style={{ marginTop: 0 }}>{t("fin.nudge", { n: state.streak })}</p>
          <GoogleButton big />
        </div>
      )}

      <div className="card">
        <h2>{t("fin.todayBoard")} {board ? `(${t("fin.players", { n: board.players })})` : ""}</h2>
        <ul className="list">
          {board?.top.map((r) => <li key={r.place + r.name} className={r.me ? "me" : ""}><span>{r.place}. {r.name}</span><b>{r.km}</b></li>)}
        </ul>
        {board?.mine && board.mine.place > 10 && <p className="mut">{t("fin.myPlace", { n: board.mine.place })}</p>}
        <div className="inline">
          <input value={edit} onChange={(e) => setEdit(e.target.value)} aria-label={t("fin.yourName")} maxLength={24} />
          <button className="small alt" onClick={rename}>{t("fin.rename")}</button>
        </div>
        {msg && <p className="mut">{msg}</p>}
      </div>
    </>
  );
}

const kindOf = (km: number) => (km >= 300 ? "hattrick" : km >= 200 ? "gol" : km >= 160 ? "asistencija" : km >= 120 ? "sansa" : km >= 80 ? "progresivan" : km >= 40 ? "pas" : "centrsut");

const TIERS = [20, 40, 80, 120, 160, 200, 300];
const fold = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function Answers({ log, report }: { log: LogItem[]; report: (pos: number) => Promise<void> }) {
  const t = useT();
  const [cats, setCats] = useState<PointsCat[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [tab, setTab] = useState<Record<number, number>>({});
  const [qs, setQs] = useState<Record<number, string>>({});
  useEffect(() => { api<{ categories: PointsCat[] }>("/api/play/answers").then((r) => r.ok && setCats(r.data.categories)); }, []);
  const rows = cats ?? log.map((l) => ({ category: l.category, mine: { input: l.input, status: l.status, km: l.km }, top: [] as PointsRow[], total: 0 }));
  return (
    <div className="ans">
      {rows.map((c, i) => {
        const l = log[i];
        const has = c.mine && c.mine.status !== "empty" && c.mine.status !== "late" && !!c.mine.input;
        const mineRow = c.top.find((r) => r.mine);
        const isOpen = open === i && !!cats;
        const cur = tab[i] ?? 0;
        const needle = fold(qs[i] ?? "");
        const list = c.top.filter((r) => (!cur || r.km === cur) && (!needle || fold(r.display).includes(needle)));
        return (
          <div key={c.category + i} className="ans-item">
            <button className="ans-head" onClick={() => cats && setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
              <span className="ans-ico">{mineRow ? ICON[kindOf(mineRow.km)] : "—"}</span>
              <span className="ans-txt">
                <small>{c.category}</small>
                <b>{has ? (mineRow?.display ?? c.mine!.input) : t("pts.none")}</b>
              </span>
              <span className="ans-km">+{c.mine?.km ?? 0}</span>
              {cats && <span className="ans-chev">{isOpen ? "▴" : "▾"}</span>}
            </button>
            {l?.status === "unlisted" && <p className="mut ans-note">{t("fin.unlisted")} <button type="button" className="small alt" onClick={() => void report(l.pos)}>{t("fin.report")}</button></p>}
            {l?.status === "pending" && <p className="mut ans-note">{t("fin.pending")}</p>}
            {isOpen && (
              <div className="ans-body">
                <div className="ans-pills">
                  {[0, ...TIERS].map((km) => {
                    const n = km ? c.top.filter((r) => r.km === km).length : c.top.length;
                    if (!n) return null;
                    return (
                      <button key={km} className={"ans-pill" + (cur === km ? " on" : "")} onClick={() => setTab({ ...tab, [i]: km })} title={km ? `${t(`fin.t.${kindOf(km)}` as Key)} · +${km}` : undefined} aria-label={km ? `${t(`fin.t.${kindOf(km)}` as Key)} +${km}` : t("pts.all")}>
                        {km ? <span className="ans-pico">{ICON[kindOf(km)]}</span> : <b>{t("pts.all")}</b>}
                        <span>{n}</span>
                      </button>
                    );
                  })}
                </div>
                <input className="ans-search" value={qs[i] ?? ""} onChange={(e) => setQs({ ...qs, [i]: e.target.value })} placeholder={t("pts.search", { n: c.top.length })} aria-label={t("pts.search", { n: c.top.length })} />
                <p className="mut ans-cap">{t("pts.cap")}</p>
                <ul className="ans-list">
                  {list.map((r) => (
                    <li key={r.id} className={r.mine ? "me" : ""}>
                      <span className="ans-ri">{ICON[kindOf(r.km)]}</span>
                      <span className="ans-rn">{r.display}{r.mine ? ` ★ ${t("pts.you")}` : ""}</span>
                      <span className="ans-rp">{r.percent < 1 ? "<1" : Math.round(r.percent)} %</span>
                      <b className="ans-rk">+{r.km}</b>
                    </li>
                  ))}
                  {!list.length && <li className="mut">—</li>}
                </ul>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Leagues() {
  const t = useT();
  const [leagues, setLeagues] = useState<League[]>([]);
  const [code, setCode] = useState("");
  const [lname, setLname] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(() => { api<{ leagues: League[] }>("/api/leagues").then((r) => r.ok && setLeagues(r.data.leagues)); }, []);
  useEffect(load, [load]);

  async function create() {
    const r = await api<{ code?: string; error?: string }>("/api/leagues", { name: lname });
    if (r.ok) { setMsg(t("lg.created", { code: r.data.code ?? "" })); setLname(""); load(); } else setMsg(r.data.error ?? t("c.failed"));
  }
  async function join() {
    const r = await api<{ error?: string }>("/api/leagues/join", { code });
    if (r.ok) { setMsg(t("lg.joined")); setCode(""); load(); } else setMsg(r.data.error ?? t("c.failed"));
  }

  return (
    <div className="card">
      <h2>{t("lg.title")}</h2>
      {leagues.map((l) => (
        <div key={l.code} style={{ marginBottom: 12 }}>
          <div className="row"><b>{l.name}</b><span className="mut">{t("lg.code", { code: l.code, n: l.members })}</span></div>
          <ul className="list">{l.today.map((t) => <li key={t.name + t.place}><span>{t.place}. {t.name}</span><b>{t.km}</b></li>)}</ul>
          {l.today.length === 0 && <p className="mut">{t("lg.none")}</p>}
        </div>
      ))}
      <div className="inline"><input value={lname} onChange={(e) => setLname(e.target.value)} placeholder={t("lg.newName")} maxLength={40} /><button className="small" onClick={create}>{t("lg.create")}</button></div>
      <div className="inline"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("lg.codePh")} maxLength={12} /><button className="small alt" onClick={join}>{t("lg.join")}</button></div>
      {msg && <p className="mut">{msg}</p>}
    </div>
  );
}
