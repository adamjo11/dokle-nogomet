"use client";
import { useCallback, useEffect, useState } from "react";

type Item = { id: string; display: string; hits: number; category: string; edition: string; similar: { id: string; display: string }[] };
type Stats = { users: number; plays: number; finished: number; pending: number };

export default function Admin() {
  const [state, setState] = useState<"loading" | "login" | "ready">("loading");
  const [items, setItems] = useState<Item[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/pending", { cache: "no-store" });
    if (r.status === 401) { setState("login"); return; }
    if (!r.ok) { setMsg("Greška pri učitavanju."); setState("ready"); return; }
    const d = await r.json();
    setItems(d.items); setStats(d.stats); setState("ready");
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function login(e: React.FormEvent) {
    e.preventDefault(); setMsg("");
    const r = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { setToken(""); await load(); } else setMsg(d.error ?? "Prijava nije uspjela.");
  }

  async function act(id: string, action: "approve" | "reject" | "merge", into?: string) {
    setBusy(true); setMsg("");
    const r = await fetch("/api/admin/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: Number(id), action, into: into ? Number(into) : undefined }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) setMsg(d.error ?? "Nije uspjelo.");
    await load();
  }

  if (state === "loading") return <main><h1>Admin</h1><p className="sub">Učitavam…</p></main>;

  if (state === "login") return (
    <main>
      <h1>Admin</h1>
      <form className="card" onSubmit={login}>
        <h2>Prijava</h2>
        <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Admin lozinka" aria-label="Admin lozinka" autoComplete="current-password" />
        <button>Prijavi se</button>
        {msg && <div className="err">{msg}</div>}
      </form>
    </main>
  );

  return (
    <main>
      <h1>Admin <span>moderacija</span></h1>
      {stats && <p className="sub">{stats.users} igrača · {stats.plays} partija ({stats.finished} završenih) · {stats.pending} na čekanju</p>}
      {msg && <div className="err">{msg}</div>}
      {items.length === 0 && <div className="card">Nema odgovora na čekanju. 🎉</div>}
      {items.map((it) => (
        <div className="card" key={it.id}>
          <div className="row"><b style={{ fontSize: 18 }}>{it.display}</b><span className="mut">{it.hits}× upisano</span></div>
          <div className="mut">{it.category} · {it.edition}</div>
          <div className="inline">
            <button className="small" disabled={busy} onClick={() => act(it.id, "approve")}>Odobri kao novi</button>
            <button className="small alt" disabled={busy} onClick={() => act(it.id, "reject")}>Odbij</button>
          </div>
          {it.similar.length > 0 && (
            <>
              <p className="mut" style={{ margin: "10px 0 4px" }}>Isto kao postojeći odgovor? Spoji kao varijantu:</p>
              <div className="inline" style={{ flexWrap: "wrap" }}>
                {it.similar.map((s) => <button key={s.id} className="small alt" disabled={busy} onClick={() => act(it.id, "merge", s.id)}>→ {s.display}</button>)}
              </div>
            </>
          )}
        </div>
      ))}
    </main>
  );
}
