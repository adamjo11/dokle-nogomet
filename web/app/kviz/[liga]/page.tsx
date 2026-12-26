"use client";
import Link from "next/link";
import { shareResult } from "@/lib/share";
import { useArchive, withDate } from "@/lib/archiveClient";
import ArchiveBanner from "../../ArchiveBanner";
import { use, useCallback, useEffect, useRef, useState } from "react";
import Board from "../../Board";
import { useT } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/hr";
import { stepSound, levelSound, soundOn, setSound } from "@/lib/sound";

const LEAGUES = ["pl", "hnl", "bl", "la", "sa", "cl"];
type Log = { q: string; options: string[]; correct: number; mine: number; explanation: string | null };
type State = {
  league: string; total: number; pos: number; secondsPerQ: number; left: number; finished: boolean; correct: number; totalMs: number;
  question: { q: string; options: string[] } | null; log: Log[];
};
type Fb = { mine: number; correct: number; explanation: string | null };

async function api<T>(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(withDate(body)) });
  return { ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as T };
}

export default function QuizPlay({ params }: { params: Promise<{ liga: string }> }) {
  const { liga } = use(params);
  const t = useT();
  const arch = useArchive();
  const [st, setSt] = useState<State | null>(null);
  const [intro, setIntro] = useState<number | null>(null);
  const [none, setNone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(30);
  const [fb, setFb] = useState<Fb | null>(null);
  const [copied, setCopied] = useState(false);
  const [snd, setSnd] = useState(true);
  const deadline = useRef(0);
  const name = LEAGUES.includes(liga) ? t(`quiz.l.${liga}` as Key) : "";

  useEffect(() => setSnd(soundOn()), []);
  const apply = useCallback((s: State) => {
    deadline.current = Date.now() + s.left * 1000;
    setLeft(Math.ceil(s.left));
    setSt(s);
  }, []);

  useEffect(() => {
    if (!LEAGUES.includes(liga)) { setError(t("c.unavailable")); return; }
    api<{ state: State | null; total: number }>("/api/kviz/play", { league: liga, peek: true }).then((r) => {
      if (!r.ok) { setError(t("c.unavailable")); return; }
      if (r.data.state) apply(r.data.state);
      else if (r.data.total > 0) setIntro(r.data.total);
      else setNone(true);
    });
  }, [liga]); // eslint-disable-line react-hooks/exhaustive-deps

  const begin = useCallback(async () => {
    setBusy(true);
    const r = await api<{ state: State }>("/api/kviz/play", { league: liga });
    setBusy(false);
    if (r.ok && r.data.state) { setIntro(null); apply(r.data.state); } else setError(t("c.unavailable"));
  }, [liga, apply, t]);

  const submit = useCallback(async (choice: number) => {
    if (busy || fb || !st || st.finished) return;
    setBusy(true); setError("");
    const r = await api<{ state?: State }>("/api/kviz/answer", { league: liga, pos: st.pos, choice });
    setBusy(false);
    const ns = r.data.state;
    if (!ns) { setError(r.status === 429 ? t("c.tooMany") : t("c.sendFail")); return; }
    if (r.status === 409 || ns.log.length <= st.pos) { apply(ns); return; }
    const item = ns.log[st.pos];
    const right = item.mine === item.correct;
    stepSound(right ? "sansa" : "stoji");
    setFb({ mine: item.mine, correct: item.correct, explanation: item.explanation });
    setTimeout(() => {
      setFb(null); apply(ns);
      if (ns.finished && ns.correct === ns.total) setTimeout(() => levelSound(5), 300);
    }, 3000);
  }, [busy, fb, st, liga, apply, t]);

  useEffect(() => {
    if (!st || st.finished || fb) return;
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setLeft(Math.min(s, st.secondsPerQ));
      if (s <= 0) { clearInterval(id); void submit(-1); }
    }, 200);
    return () => clearInterval(id);
  }, [st, fb, submit]);

  const back = arch ? `/kviz?datum=${arch}` : "/kviz";
  const title = <><h1>{t("quiz.h1a")} <span>{t("quiz.h1b")}</span></h1><ArchiveBanner /></>;
  const head = <p className="sub"><Link href={back}>← {t("quiz.back")}</Link> · <b>{name}</b></p>;

  if (!st && intro !== null) return (
    <main className="narrow">
      {title}{head}
      <div className="card">
        <h2>{t("quiz.introTitle")}</h2>
        <p>{t("quiz.intro1", { n: intro })}</p>
        <p>{t("quiz.intro2", { s: 30 })}</p>
        <p className="mut">{t("quiz.intro3")}</p>
        <button disabled={busy} onClick={() => void begin()}>{t("fin.start")}</button>
        {error && <div className="err">{error}</div>}
      </div>
    </main>
  );
  if (!st) return <main className="narrow">{title}{head}<p className="sub">{error || (none ? t("quiz.noToday") : t("c.loading"))}</p></main>;

  const cur = st.question;
  if (!st.finished && cur) return (
    <main className="narrow">
      {title}{head}
      <div className="card">
        <div className="row">
          <span className="mut">{t("quiz.q", { a: Math.min(st.pos + 1, st.total), b: st.total })}</span>
          <span className="row" style={{ gap: 8 }}>
            <button type="button" className="small alt" aria-pressed={snd} aria-label={t("fin.sound")} onClick={() => { const n = !snd; setSound(n); setSnd(n); }}>{snd ? "🔊" : "🔇"}</button>
            <span className="timer" aria-live="off">{fb ? "·" : left}</span>
          </span>
        </div>
        <div className="bar"><i style={{ width: fb ? "0%" : `${(left / st.secondsPerQ) * 100}%` }} /></div>
        <p className="qtext">{cur.q}</p>
        <div className="qopts">
          {cur.options.map((o, i) => (
            <button key={i} type="button" className={"alt qo" + (fb ? (i === fb.correct ? " ok" : i === fb.mine ? " bad" : " dim") : "")} disabled={busy || !!fb} onClick={() => void submit(i)}>{o}</button>
          ))}
        </div>
        {fb && (
          <div className={fb.mine === fb.correct ? "last" : "err"} role="status" style={{ marginTop: 12 }}>
            <b>{fb.mine === fb.correct ? t("quiz.right") : fb.mine < 0 ? t("quiz.timeout") : t("quiz.wrong")}</b>
            {fb.mine !== fb.correct && <> {t("quiz.correctWas", { a: cur.options[fb.correct] })}</>}
            {fb.explanation && <div className="mut" style={{ marginTop: 4 }}>{fb.explanation}</div>}
          </div>
        )}
        {error && <div className="err">{error}</div>}
      </div>
    </main>
  );

  const share = `${t("quiz.share")} ${name} 🧠 ${st.correct}/${st.total}\n` + st.log.map((l) => (l.mine === l.correct ? "🟩" : "🟥")).join("");
  return (
    <main className="narrow">
      {title}{head}
      <div className={"result " + (st.correct >= Math.ceil(st.total / 2) ? "win" : "lose")} role="status">
        <div className="whistle">{t("c.ft")}</div>
        <div className="emo">{st.correct === st.total ? "🏆" : st.correct >= Math.ceil(st.total / 2) ? "👏" : "😅"}</div>
        <div className="who">{t("quiz.result", { n: st.correct, m: st.total })}</div>
        {st.correct === st.total && <div className="mut">{t("quiz.perfect")}</div>}
        <button onClick={() => { void shareResult(share).then((ok) => { if (!ok) return; setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? t("c.copied") : t("c.copy")}</button>
      </div>
      <div className="card">
        <h2>{t("quiz.review")}</h2>
        {st.log.map((l, i) => (
          <div key={i} style={{ marginBottom: 14 }}>
            <p className="qtext" style={{ marginBottom: 6 }}>{i + 1}. {l.q}</p>
            {l.options.map((o, j) => (
              <div key={j} className={"qrev" + (j === l.correct ? " ok" : j === l.mine ? " bad" : "")}>{j === l.correct ? "✓" : j === l.mine ? "✗" : "•"} {o}{j === l.mine && j !== l.correct ? ` (${t("quiz.yours")})` : ""}</div>
            ))}
            {l.mine < 0 && <div className="mut">{t("quiz.timeout")}</div>}
            {l.explanation && <div className="mut" style={{ marginTop: 4 }}>{l.explanation}</div>}
          </div>
        ))}
        <Link href={back}><button className="alt">{t("quiz.back")}</button></Link>
      </div>
      {!arch && <Board game={`kviz_${liga}`} refresh={`${st.correct}${st.finished}`} />}
    </main>
  );
}
