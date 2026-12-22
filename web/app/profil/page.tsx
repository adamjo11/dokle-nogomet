"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AVATARS } from "@/lib/avatars";
import { useI18n } from "@/lib/i18n";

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

export default function Profil() {
  const { t } = useI18n();
  const [me, setMe] = useState<Me | null>(null);
  const [st, setSt] = useState<Stats | null>(null);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reps, setReps] = useState<{ id: string; text: string; category: string; status: "pending" | "approved" | "rejected"; reason: string | null; merged_to: string | null; date: string }[]>([]);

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

      <div className="card">
        <h2>{t("prof.stats")}</h2>
        {!st || st.empty ? <p className="mut">{t("prof.noStats")}</p> : (
          <div className="stats">
            <div><span className="mut">🏆 {t("nav.finale")}</span><b>{st.finale.played}</b><small>{t("prof.games")}{st.finale.best !== null ? ` · ${t("prof.record", { n: Math.min(st.finale.best, 1000) })}` : ""}</small></div>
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
            <a className="linkbtn" href="/api/auth/google">{t("c.google")}</a>
          </>
        ) : <p className="mut" style={{ margin: 0 }}>{t("prof.googleOff")}</p>}
        <p className="mut" style={{ marginBottom: 0 }}><Link href="/privatnost">{t("c.privacy")}</Link> · <button className="linklike" onClick={del}>{t("c.deleteAcc")}</button></p>
      </div>
    </main>
  );
}
