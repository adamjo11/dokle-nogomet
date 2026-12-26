"use client";
import Link from "next/link";
import GoogleButton from "../GoogleButton";
import { useEffect, useState } from "react";
import { AVATARS } from "@/lib/avatars";
import { useI18n } from "@/lib/i18n";
import PushToggle from "../PushToggle";

type Me = { name: string | null; email: string | null; signedIn: boolean; googleEnabled: boolean; avatar: string | null };
type Stats = {
  empty?: boolean; since: string | null;
  finale: { played: number; best: number | null };
  karijera: { played: number; wins: number; avg: number | null };
  igrac: { played: number; wins: number; avg: number | null };
  bingo: { played: number; best: number | null };
};

async function send(body: unknown) {
  const r = await fetch("/api/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: r.ok, data: await r.json().catch(() => ({})) as { name?: string; avatar?: string | null; error?: string } };
}


type Hist = {
  days: string[]; date?: string; isToday?: boolean;
  finale?: { km: number; done: boolean; rank: number | null; of: number; answers: { pos: number; category: string; input: string | null; km: number; mult: number; status: string }[] } | null;
  karijera?: { won: boolean; done: boolean; n: number; name: string | null } | null;
  igrac?: { won: boolean; done: boolean; n: number; name: string | null } | null;
  box?: { score: number; done: boolean; rank: number; of: number } | null;
  kviz?: { league: string; done: boolean; total: number; correct: number }[];
};
const LEAGUES: Record<string, string> = { pl: "Premier liga", hnl: "HNL", bl: "Bundesliga", la: "La Liga", sa: "Serie A", cl: "Liga prvaka" };
const fmtDay = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}.`;

function History() {
  const { t } = useI18n();
  const [h, setH] = useState<Hist | null>(null);
  const [date, setDate] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/me/history" + (date ? "?date=" + date : ""), { cache: "no-store" }).then((r) => r.json()).then((j: Hist) => {
      setH(j);
      if (!date && j.days?.length) setDate(j.days[0]);
    }).catch(() => {});
  }, [date]);
  if (!h || !h.days?.length) return null;
  const clueLine = (g?: { won: boolean; done: boolean; n: number; name: string | null } | null) =>
    !g ? "—" : !g.done ? t("hist.live") : `${g.won ? t("hist.won") : t("hist.lost")} · ${t("hist.tries", { n: g.n })}${g.name ? ` · ${g.name}` : ""}`;
  return (
    <div className="card">
      <h2>{t("hist.title")}</h2>
      <select value={date ?? ""} onChange={(e) => setDate(e.target.value)} aria-label={t("hist.pick")}>
        {h.days.map((d) => <option key={d} value={d}>{fmtDay(d)}</option>)}
      </select>
      {h.date === date && (
        <div className="stats" style={{ marginTop: 12 }}>
          <div><span className="mut">🏆 {t("nav.finale")}</span><b>{h.finale ? h.finale.km : "—"}</b><small>{h.finale ? (h.finale.done ? (h.finale.rank ? t("hist.rank", { n: h.finale.rank, m: h.finale.of }) : "") : t("hist.live")) : t("hist.none")}</small></div>
          <div><span className="mut">🧭 {t("career.share")}</span><small style={{ fontSize: 14 }}>{clueLine(h.karijera)}</small></div>
          <div><span className="mut">🕵️ {t("player.share")}</span><small style={{ fontSize: 14 }}>{clueLine(h.igrac)}</small></div>
          <div><span className="mut">🧩 Box2Box</span><b>{h.box ? h.box.score : "—"}</b><small>{h.box ? (h.box.done ? t("hist.rank", { n: h.box.rank, m: h.box.of }) : t("hist.live")) : t("hist.none")}</small></div>
        </div>
      )}
      {h.date === date && !!h.kviz?.length && (
        <p style={{ margin: "10px 0 0" }}>❓ {t("nav.quiz")}: {h.kviz.map((k) => `${LEAGUES[k.league] ?? k.league} ${k.done ? `${k.correct}/${k.total}` : "…"}`).join(" · ")}</p>
      )}
      {h.date === date && !!h.finale?.answers.length && (
        <>
          <h3 style={{ margin: "14px 0 6px" }}>{t("hist.answers")}</h3>
          <ul className="list">
            {h.finale.answers.map((a) => (
              <li key={a.pos} style={{ flexWrap: "wrap" }}>
                <span><span className="mut">{a.category}:</span> {a.input || "—"}{a.status === "pending" ? " ⏳" : ""}{a.mult !== 1 ? ` ×${String(a.mult).replace(".", ",")}` : ""}</span>
                <b>+{a.km}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export default function Profil() {
  const { t } = useI18n();
  const [me, setMe] = useState<Me | null>(null);
  const [st, setSt] = useState<Stats | null>(null);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reps, setReps] = useState<{ id: string; text: string; category: string; status: "pending" | "approved" | "rejected"; reason: string | null; merged_to: string | null; km?: number | null; date: string }[]>([]);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then((j: Me) => { setMe(j); setName(j.name ?? ""); }).catch(() => {});
    fetch("/api/reports", { cache: "no-store" }).then((r) => r.json()).then((j) => setReps(j.items ?? [])).catch(() => {});
    fetch("/api/me/stats", { cache: "no-store" }).then((r) => r.json()).then((j) => !j.error && setSt(j)).catch(() => {});
  }, []);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const r = await send({ name });
    setBusy(false);
    if (r.ok && r.data.name) { setMe((m) => (m ? { ...m, name: r.data.name! } : m)); setName(r.data.name); setMsg({ ok: true, t: t("prof.nameSaved") }); }
    else setMsg({ ok: false, t: r.data.error ?? t("c.failed") });
  }
  async function saveAvatar(a: string | null) {
    setMsg(null);
    const r = await send({ avatar: a });
    if (r.ok) { setMe((m) => (m ? { ...m, avatar: a } : m)); setMsg({ ok: true, t: a ? t("prof.avatarSaved") : t("prof.avatarRemoved") }); }
    else setMsg({ ok: false, t: r.data.error ?? t("c.failed") });
  }
  async function logout() { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/"; }
  async function del() {
    if (!window.confirm(t("c.confirmDelete"))) return;
    const r = await fetch("/api/me/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
    if (r.ok) window.location.href = "/"; else setMsg({ ok: false, t: t("c.deleteFail") });
  }

  if (!me) return <main className="narrow"><h1>{t("prof.h1a")} <span>{t("prof.h1b")}</span></h1><p className="sub">{t("c.loading")}</p></main>;
  if (me.name === null) return (
    <main className="narrow"><h1>{t("prof.h1a")} <span>{t("prof.h1b")}</span></h1><p className="sub">{t("prof.empty")}</p><Link className="linkbtn" href="/">{t("prof.toGames")}</Link></main>
  );

  const winRate = (x: { played: number; wins: number }) => (x.played ? Math.round((x.wins / x.played) * 100) + "%" : "–");

  return (
    <main className="narrow">
      <div className="prof-head">
        <div className="avatar" aria-hidden>{me.avatar ?? "⚽"}</div>
        <div>
          <h1 style={{ fontSize: 28 }}>{me.name}</h1>
          <p className="mut" style={{ margin: "4px 0 0" }}>{me.signedIn ? `${t("prof.googleAs")}${me.email ? ` (${me.email})` : ""}` : t("c.guestPlay")}{st?.since ? ` · ${t("prof.since", { d: st.since })}` : ""}</p>
        </div>
      </div>

      <div className="card">
        <h2>{t("prof.nameTitle")}</h2>
        <form onSubmit={saveName} className="inline" style={{ marginTop: 0 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} aria-label={t("prof.namePh")} placeholder={t("prof.namePh")} />
          <button className="small" disabled={busy || name.trim().length < 2 || name.trim() === me.name}>{t("c.save")}</button>
        </form>
        <p className="mut" style={{ marginBottom: 0 }}>{t("prof.nameRule")}</p>

        <h2 style={{ marginTop: 22 }}>{t("prof.avatar")}</h2>
        <div className="avs">
          {AVATARS.map((a) => <button key={a} type="button" className={"av" + (me.avatar === a ? " on" : "")} onClick={() => saveAvatar(a)} aria-label={`Avatar ${a}`} aria-pressed={me.avatar === a}>{a}</button>)}
        </div>
        {me.avatar && <button className="linklike" style={{ marginTop: 10 }} onClick={() => saveAvatar(null)}>{t("prof.avatarRemove")}</button>}
        {msg && <div className={msg.ok ? "last" : "err"} style={{ marginTop: 12 }} role="status">{msg.t}</div>}
      </div>

      <PushToggle />

      <History />
      <div className="card">
        <h2>{t("prof.stats")}</h2>
        {!st || st.empty ? <p className="mut">{t("prof.noStats")}</p> : (
          <div className="stats">
            <div><span className="mut">🏆 {t("nav.finale")}</span><b>{st.finale.played}</b><small>{t("prof.games")}{st.finale.best !== null ? ` · ${t("prof.record", { n: st.finale.best })}` : ""}</small></div>
            <div><span className="mut">🧭 {t("career.share")}</span><b>{winRate(st.karijera)}</b><small>{t("prof.solved", { a: st.karijera.wins, b: st.karijera.played })}{st.karijera.avg ? ` · ${t("prof.avg", { n: st.karijera.avg })}` : ""}</small></div>
            <div><span className="mut">🕵️ {t("player.share")}</span><b>{winRate(st.igrac)}</b><small>{t("prof.solved", { a: st.igrac.wins, b: st.igrac.played })}{st.igrac.avg ? ` · ${t("prof.avg", { n: st.igrac.avg })}` : ""}</small></div>
            <div><span className="mut">🎯 {t("nav.bingo")}</span><b>{st.bingo.played}</b><small>{t("prof.games")}{st.bingo.best !== null && st.bingo.played > 0 ? ` · ${t("prof.bestBingo", { n: st.bingo.best })}` : ""}</small></div>
          </div>
        )}
      </div>

      <div className="card">
        <h2>{t("rep.title")}</h2>
        {reps.length === 0 ? <p className="mut" style={{ marginBottom: 0 }}>{t("rep.none")}</p> : (
          <ul className="list">
            {reps.map((r) => (
              <li key={r.id} style={{ display: "block" }}>
                <div className="row"><b>{r.text}</b><span>{r.status === "approved" ? `✅ ${t("rep.approved")}` : r.status === "rejected" ? `❌ ${t("rep.rejected")}` : `⏳ ${t("rep.pending")}`}</span></div>
                <div className="mut">{r.category} · {r.date}</div>
                {r.status === "approved" && !!r.km && <div className="mut">{t("rep.points", { km: r.km })}</div>}
                {r.status === "approved" && r.merged_to && <div className="mut">{t("rep.mergedTo", { a: r.merged_to })}</div>}
                {r.status === "rejected" && r.reason && <div className="mut">{t("rep.reason")}: {r.reason}</div>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card">
        <h2>{t("prof.account")}</h2>
        {me.signedIn ? (
          <button className="alt" style={{ marginTop: 0 }} onClick={logout}>{t("c.logout")}</button>
        ) : me.googleEnabled ? (
          <>
            <p className="mut" style={{ marginTop: 0 }}>{t("prof.googleHint")}</p>
            <GoogleButton big />
          </>
        ) : <p className="mut" style={{ margin: 0 }}>{t("prof.googleOff")}</p>}
        <p className="mut" style={{ marginBottom: 0 }}><Link href="/privatnost">{t("c.privacy")}</Link> · <button className="linklike" onClick={del}>{t("c.deleteAcc")}</button></p>
      </div>
    </main>
  );
}
