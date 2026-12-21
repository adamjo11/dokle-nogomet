"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AVATARS } from "@/lib/avatars";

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
  const [me, setMe] = useState<Me | null>(null);
  const [st, setSt] = useState<Stats | null>(null);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then((j: Me) => { setMe(j); setName(j.name ?? ""); }).catch(() => {});
    fetch("/api/me/stats", { cache: "no-store" }).then((r) => r.json()).then((j) => !j.error && setSt(j)).catch(() => {});
  }, []);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const r = await send({ name });
    setBusy(false);
    if (r.ok && r.data.name) { setMe((m) => (m ? { ...m, name: r.data.name! } : m)); setName(r.data.name); setMsg({ ok: true, t: "Ime je spremljeno za sve igre." }); }
    else setMsg({ ok: false, t: r.data.error ?? "Nije uspjelo." });
  }
  async function saveAvatar(a: string | null) {
    setMsg(null);
    const r = await send({ avatar: a });
    if (r.ok) { setMe((m) => (m ? { ...m, avatar: a } : m)); setMsg({ ok: true, t: a ? "Avatar je spremljen." : "Avatar je uklonjen." }); }
    else setMsg({ ok: false, t: r.data.error ?? "Nije uspjelo." });
  }
  async function logout() { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/"; }
  async function del() {
    if (!window.confirm("Trajno obrisati račun i sve tvoje podatke (partije, odgovore, lige)? Ovo se ne može poništiti.")) return;
    const r = await fetch("/api/me/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
    if (r.ok) window.location.href = "/"; else setMsg({ ok: false, t: "Brisanje nije uspjelo. Pokušaj ponovno." });
  }

  if (!me) return <main className="narrow"><h1>Moj <span>profil</span></h1><p className="sub">Učitavam…</p></main>;
  if (me.name === null) return (
    <main className="narrow"><h1>Moj <span>profil</span></h1><p className="sub">Profil nastaje kad odigraš prvu igru.</p><Link className="linkbtn" href="/">Na igre</Link></main>
  );

  const winRate = (x: { played: number; wins: number }) => (x.played ? Math.round((x.wins / x.played) * 100) + "%" : "–");

  return (
    <main className="narrow">
      <div className="prof-head">
        <div className="avatar" aria-hidden>{me.avatar ?? "⚽"}</div>
        <div>
          <h1 style={{ fontSize: 28 }}>{me.name}</h1>
          <p className="mut" style={{ margin: "4px 0 0" }}>{me.signedIn ? `Prijavljen/a Googlom${me.email ? ` (${me.email})` : ""}` : "Igraš kao gost"}{st?.since ? ` · od ${st.since}` : ""}</p>
        </div>
      </div>

      <div className="card">
        <h2>Ime na ljestvicama</h2>
        <form onSubmit={saveName} className="inline" style={{ marginTop: 0 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} aria-label="Ime" placeholder="Tvoje ime" />
          <button className="small" disabled={busy || name.trim().length < 2 || name.trim() === me.name}>Spremi</button>
        </form>
        <p className="mut" style={{ marginBottom: 0 }}>2 do 24 znaka. Vidi se na ljestvicama svih igara i u ligama.</p>

        <h2 style={{ marginTop: 22 }}>Avatar</h2>
        <div className="avs">
          {AVATARS.map((a) => <button key={a} type="button" className={"av" + (me.avatar === a ? " on" : "")} onClick={() => saveAvatar(a)} aria-label={`Avatar ${a}`} aria-pressed={me.avatar === a}>{a}</button>)}
        </div>
        {me.avatar && <button className="linklike" style={{ marginTop: 10 }} onClick={() => saveAvatar(null)}>Ukloni avatar</button>}
        {msg && <div className={msg.ok ? "last" : "err"} style={{ marginTop: 12 }} role="status">{msg.t}</div>}
      </div>

      <div className="card">
        <h2>Statistika</h2>
        {!st || st.empty ? <p className="mut">Još nema odigranih partija.</p> : (
          <div className="stats">
            <div><span className="mut">🏆 Do finala</span><b>{st.finale.played}</b><small>partija{st.finale.best !== null ? ` · rekord ${Math.min(st.finale.best, 1000)} koraka` : ""}</small></div>
            <div><span className="mut">🧭 Pogodi karijeru</span><b>{winRate(st.karijera)}</b><small>{st.karijera.wins}/{st.karijera.played} pogođeno{st.karijera.avg ? ` · prosjek ${st.karijera.avg} pokušaja` : ""}</small></div>
            <div><span className="mut">🕵️ Pogodi igrača</span><b>{winRate(st.igrac)}</b><small>{st.igrac.wins}/{st.igrac.played} pogođeno{st.igrac.avg ? ` · prosjek ${st.igrac.avg} pokušaja` : ""}</small></div>
            <div><span className="mut">🎯 Bingo</span><b>{st.bingo.played}</b><small>partija{st.bingo.best !== null && st.bingo.played > 0 ? ` · najbolje ${st.bingo.best}/9 polja` : ""}</small></div>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Račun</h2>
        {me.signedIn ? (
          <button className="alt" style={{ marginTop: 0 }} onClick={logout}>Odjava</button>
        ) : me.googleEnabled ? (
          <>
            <p className="mut" style={{ marginTop: 0 }}>Prijavom Googlom tvoj napredak, ime i lige prate te na svakom uređaju.</p>
            <a className="linkbtn" href="/api/auth/google">Prijavi se Googlom</a>
          </>
        ) : <p className="mut" style={{ margin: 0 }}>Prijava Googlom trenutno nije uključena.</p>}
        <p className="mut" style={{ marginBottom: 0 }}><Link href="/privatnost">Pravila privatnosti</Link> · <button className="linklike" onClick={del}>Obriši moj račun</button></p>
      </div>
    </main>
  );
}
