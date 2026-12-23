"use client";
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { shareResult } from "@/lib/share";

type Row = { place: number | null; name: string; km: number | null; mine: boolean };
type League = { code: string; name: string; owner: boolean; members: number; today: Row[] };

async function api<T>(url: string, body?: unknown): Promise<{ ok: boolean; data: T }> {
  const r = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as T };
}
const fmt = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;

export default function Lige() {
  const t = useT();
  const [leagues, setLeagues] = useState<League[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [today, setToday] = useState("");
  const [code, setCode] = useState("");
  const [lname, setLname] = useState("");
  const [msg, setMsg] = useState("");
  const [invited, setInvited] = useState(false);

  const load = useCallback((d: string | null) => {
    api<{ leagues: League[]; date: string; today: string }>("/api/leagues" + (d ? "?date=" + d : "")).then((r) => {
      if (!r.ok) return;
      setLeagues(r.data.leagues); setDate(r.data.date); setToday(r.data.today);
    });
  }, []);
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("kod");
    if (k) { setCode(k.toUpperCase().slice(0, 12)); setInvited(true); }
    load(null);
  }, [load]);

  const shift = (n: number) => {
    if (!date) return;
    const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n);
    const s = d.toISOString().slice(0, 10);
    if (s <= today) load(s);
  };
  async function create() {
    const r = await api<{ code?: string; error?: string }>("/api/leagues", { name: lname });
    if (r.ok) { setMsg(t("lg.created", { code: r.data.code ?? "" })); setLname(""); load(date); } else setMsg(r.data.error ?? t("c.failed"));
  }
  async function join() {
    const r = await api<{ error?: string }>("/api/leagues/join", { code });
    if (r.ok) { setMsg(t("lg.joined")); setCode(""); setInvited(false); window.history.replaceState(null, "", "/lige"); load(date); } else setMsg(r.data.error ?? t("c.failed"));
  }
  async function leave(l: League) {
    if (!window.confirm(t("lg.confirmLeave", { name: l.name }))) return;
    const r = await api<{ error?: string }>("/api/leagues/leave", { code: l.code });
    if (r.ok) { setMsg(t("lg.left")); load(date); } else setMsg(r.data.error ?? t("c.failed"));
  }
  async function invite(l: League) {
    const link = `${location.origin}/lige?kod=${l.code}`;
    const ok = await shareResult(t("lg.inviteText", { name: l.name, code: l.code }), link);
    if (ok) setMsg(t("c.copied"));
  }

  return (
    <main className="narrow">
      <h1>{t("lg.h1a")} <span>{t("lg.h1b")}</span></h1>
      <p className="sub">{t("lg.sub")}</p>

      {invited && <div className="last" role="status">{t("lg.invitedPrompt")}</div>}

      <div className="card">
        <h2>{t("lg.join")}</h2>
        <div className="inline"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t("lg.codePh")} maxLength={12} /><button className="small" onClick={join}>{t("lg.join")}</button></div>
        <h2 style={{ marginTop: 16 }}>{t("lg.create")}</h2>
        <div className="inline"><input value={lname} onChange={(e) => setLname(e.target.value)} placeholder={t("lg.newName")} maxLength={40} /><button className="small alt" onClick={create}>{t("lg.create")}</button></div>
        {msg && <p className="mut" role="status">{msg}</p>}
      </div>

      {leagues && !leagues.length && <p className="mut">{t("lg.empty")}</p>}

      {leagues && leagues.length > 0 && date && (
        <div className="card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <button className="small alt" style={{ width: "auto" }} onClick={() => shift(-1)} aria-label="◀">◀</button>
          <b>{date === today ? t("lg.today") : fmt(date)}</b>
          <button className="small alt" style={{ width: "auto" }} onClick={() => shift(1)} disabled={date >= today} aria-label="▶">▶</button>
        </div>
      )}

      {leagues?.map((l) => (
        <div key={l.code} className="card">
          <div className="row"><h2 style={{ margin: 0 }}>{l.name}</h2><span className="mut">{t("lg.code", { code: l.code, n: l.members })}</span></div>
          <ul className="list">
            {l.today.map((r, i) => (
              <li key={r.name + i} style={r.mine ? { color: "var(--b)", fontWeight: 700 } : undefined}>
                <span>{r.place ? `${r.place}.` : "–"} {r.name}{r.mine ? ` (${t("lg.you")})` : ""}</span>
                <b>{r.km ?? "—"}</b>
              </li>
            ))}
          </ul>
          <div className="inline" style={{ marginTop: 10 }}>
            <button className="small" onClick={() => void invite(l)}>{t("lg.invite")}</button>
            <button className="small alt" onClick={() => void leave(l)}>{t("lg.leave")}</button>
          </div>
        </div>
      ))}
    </main>
  );
}
