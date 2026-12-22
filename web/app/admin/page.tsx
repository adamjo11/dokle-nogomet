"use client";
import { useCallback, useEffect, useState } from "react";

type Item = { id: string; display: string; hits: number; category: string; edition: string; similar: { id: string; display: string }[]; suggested: number | null; note: string | null; examples: { km: number; display: string }[] };
type Stats = { users: number; plays: number; finished: number; pending: number };

type AnsRow = { id: string; display: string; hits: number; prior: number; km: number; percent: number };

function Lists({ onMsg }: { onMsg: (m: string) => void }) {
  const [cats, setCats] = useState<{ slug: string; name: string; n: number }[]>([]);
  const [sel, setSel] = useState("");
  const [rows, setRows] = useState<AnsRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState("");

  const loadCats = useCallback(async () => {
    const r = await fetch("/api/admin/answers", { cache: "no-store" });
    if (r.ok) setCats((await r.json()).categories);
  }, []);
  useEffect(() => { void loadCats(); }, [loadCats]);

  async function pick(slug: string) {
    setSel(slug); setRows([]);
    if (!slug) return;
    const r = await fetch("/api/admin/answers?category=" + encodeURIComponent(slug), { cache: "no-store" });
    if (r.ok) setRows((await r.json()).answers);
  }

  async function sync() {
    setBusy(true); setReport(""); onMsg("");
    const r = await fetch("/api/admin/sync", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { onMsg(d.error ?? "Sinkronizacija nije uspjela."); return; }
    const x = d.result;
    setReport(`Gotovo: ${x.new} novih, ${x.updated} ažuriranih odgovora u ${x.categories} kategorija.` + (x.notOnList?.length ? ` Izvan popisa: ${x.notOnList.map((n: { display: string }) => n.display).join(", ")}.` : ""));
    await loadCats(); if (sel) await pick(sel);
  }

  return (
    <div className="card">
      <h2>Popis odgovora</h2>
      <p className="mut" style={{ marginTop: 0 }}>Kurirani popis je u repozitoriju. Gumb ga učitava u bazu (bez brisanja, stvarni pogoci ostaju).</p>
      <button className="small" disabled={busy} onClick={sync}>{busy ? "Učitavam…" : "Učitaj popis u bazu"}</button>
      {report && <p className="mut">{report}</p>}
      <select value={sel} onChange={(e) => void pick(e.target.value)} aria-label="Kategorija" style={{ width: "100%", marginTop: 12, padding: 10, fontSize: 16 }}>
        <option value="">Odaberi kategoriju…</option>
        {cats.map((c) => <option key={c.slug} value={c.slug}>{c.name} ({c.n})</option>)}
      </select>
      {rows.length > 0 && (
        <ul className="list" style={{ marginTop: 10, maxHeight: 420, overflow: "auto" }}>
          {rows.map((r, i) => (
            <li key={r.id}><span>{i + 1}. {r.display}</span><span className="mut" style={{ marginLeft: "auto", marginRight: 12 }}>{r.percent}% · {r.hits}×</span><b>+{r.km}</b></li>
          ))}
        </ul>
      )}
    </div>
  );
}


type Prev = { ok?: boolean; error?: string; saved?: boolean; scheduled?: string | null; slug?: string; exists?: boolean; count: number; tiers: number; active: boolean; warnings: string[]; answers: { display: string; points: number; percent: number }[] };

function AddCategory({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [person, setPerson] = useState(true);
  const [date, setDate] = useState("");
  const [prev, setPrev] = useState<Prev | null>(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(preview: boolean) {
    setBusy(true); setErr(""); setOk("");
    const r = await fetch("/api/admin/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, text, person, date, preview }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (d && d.answers) setPrev(d as Prev);
    if (!r.ok) { setErr(d.error ?? "Nije uspjelo."); return; }
    if (d.saved) {
      setOk(`Spremljeno: ${d.count} odgovora, ${d.tiers}/7 razina bodova` + (d.active ? "." : " – kategorija je neaktivna dok nema 20 odgovora.") + (d.scheduled ? ` Zakazano za ${d.scheduled}.` : ""));
      setName(""); setText(""); setDate(""); setPrev(null); onDone();
    }
  }

  const missing = prev ? Math.max(0, 10 - prev.count) : 0;
  return (
    <div className="card">
      <h2>Dodaj kategoriju</h2>
      <p className="mut" style={{ marginTop: 0 }}>Upiši naziv i zalijepi odgovore, jedan po retku, od najpoznatijeg do najmanje poznatog. Bodovi se računaju iz redoslijeda. Alternativni nazivi: <code>Jamie Vardy | vardy, jv9</code>. Preporuka je barem 20 odgovora, a najmanje 10.</p>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Naziv, npr. Igrač Leicestera (sadašnji ili bivši)" aria-label="Naziv kategorije" maxLength={90} />
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={"Jamie Vardy\nRiyad Mahrez\nN'Golo Kanté\n…"} aria-label="Popis odgovora" rows={10} style={{ width: "100%", marginTop: 8, padding: 10, fontSize: 16, fontFamily: "inherit" }} />
      <label className="mut" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <input type="checkbox" checked={person} onChange={(e) => setPerson(e.target.checked)} style={{ width: "auto" }} /> Odgovori su osobe (prezime se prihvaća samo)
      </label>
      <label className="mut" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
        Pojavi se u dnevnoj igri na datum (neobavezno):
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: "auto" }} />
      </label>
      <div className="inline" style={{ marginTop: 10 }}>
        <button className="small alt" disabled={busy || !name || !text} onClick={() => void send(true)}>Pregled bodova</button>
        <button className="small" disabled={busy || !name || !text} onClick={() => void send(false)}>Spremi kategoriju</button>
      </div>
      {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
      {ok && <p style={{ marginTop: 8 }}>{ok}</p>}
      {prev && (
        <>
          <p className="mut" style={{ marginBottom: 4 }}>
            {prev.count} odgovora · {prev.tiers}/7 razina bodova · {prev.active ? "bit će aktivna" : `neaktivna, fali još ${missing}`}{prev.exists ? " · naziv već postoji" : ""}
          </p>
          {prev.warnings.length > 0 && <p className="err" style={{ margin: "4px 0" }}>{prev.warnings.slice(0, 8).join(" · ")}</p>}
          <ul className="list" style={{ maxHeight: 360, overflow: "auto" }}>
            {prev.answers.map((a, i) => (
              <li key={i}><span>{i + 1}. {a.display}</span><span className="mut" style={{ marginLeft: "auto", marginRight: 12 }}>{a.percent}%</span><b>+{a.points}</b></li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Schedule({ cats }: { cats: { slug: string; name: string; n: number }[] }) {
  const [items, setItems] = useState<{ date: string; slug: string; name: string }[]>([]);
  const [slug, setSlug] = useState("");
  const [date, setDate] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/schedule", { cache: "no-store" });
    if (r.ok) setItems((await r.json()).items);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function add() {
    setMsg("");
    const r = await fetch("/api/admin/schedule", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, date }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(d.error ?? "Nije uspjelo."); else setMsg("Zakazano.");
    await load();
  }
  async function del(i: { date: string; slug: string }) {
    await fetch("/api/admin/schedule", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: i.slug, date: i.date }) });
    await load();
  }
  return (
    <div className="card">
      <h2>Raspored kategorija</h2>
      <p className="mut" style={{ marginTop: 0 }}>Odaberi postojeću kategoriju i dan (od sutra, najviše 8 po danu). Ostatak dnevne igre popunjava se nasumično.</p>
      <select value={slug} onChange={(e) => setSlug(e.target.value)} aria-label="Kategorija za raspored" style={{ width: "100%", padding: 10, fontSize: 16 }}>
        <option value="">Odaberi kategoriju…</option>
        {cats.filter((c) => c.n >= 10).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </select>
      <div className="inline" style={{ marginTop: 8 }}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: "auto" }} />
        <button className="small" disabled={!slug || !date} onClick={() => void add()}>Zakaži</button>
      </div>
      {msg && <p className="mut">{msg}</p>}
      {items.length > 0 && (
        <ul className="list" style={{ marginTop: 10 }}>
          {items.map((i) => (
            <li key={i.date + i.slug}><span>{i.date} · {i.name}</span><button className="small alt" style={{ marginLeft: "auto" }} onClick={() => void del(i)}>Ukloni</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Admin() {
  const [state, setState] = useState<"loading" | "login" | "ready">("loading");
  const [items, setItems] = useState<Item[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [cats, setCats] = useState<{ slug: string; name: string; n: number }[]>([]);
  const [catKey, setCatKey] = useState(0);
  const [tab, setTab] = useState<"kategorije" | "odgovori">("kategorije");
  useEffect(() => {
    void fetch("/api/admin/answers", { cache: "no-store" }).then(async (r) => { if (r.ok) setCats((await r.json()).categories); });
  }, [catKey]);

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

  const [pick, setPick] = useState<Record<string, number>>({});
  async function act(id: string, action: "approve" | "reject" | "merge", into?: string, km?: number) {
    setBusy(true); setMsg("");
    const r = await fetch("/api/admin/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: Number(id), action, into: into ? Number(into) : undefined, km }) });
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
      <div className="inline" style={{ marginBottom: 12 }} role="tablist">
        <button role="tab" aria-selected={tab === "kategorije"} className={"small" + (tab === "kategorije" ? "" : " alt")} onClick={() => setTab("kategorije")}>Dodaj kategoriju</button>
        <button role="tab" aria-selected={tab === "odgovori"} className={"small" + (tab === "odgovori" ? "" : " alt")} onClick={() => setTab("odgovori")}>Pristigli odgovori{stats ? ` (${stats.pending})` : ""}</button>
      </div>
      {tab === "kategorije" && (
        <>
          <AddCategory onDone={() => setCatKey((k) => k + 1)} />
          <Schedule cats={cats} />
          <Lists key={catKey} onMsg={setMsg} />
        </>
      )}
      {tab === "odgovori" && (
        <>
          <p className="mut">Odgovori koje su igrači prijavili na provjeru (0 bodova dok ih ne odobriš).</p>
      {items.length === 0 && <div className="card">Nema odgovora na čekanju. 🎉</div>}
      {items.map((it) => (
        <div className="card" key={it.id}>
          <div className="row"><b style={{ fontSize: 18 }}>{it.display}</b><span className="mut">{it.hits}× upisano</span></div>
          <div className="mut">{it.category} · {it.edition}</div>
          {(it.suggested || it.note) && <p style={{ margin: "6px 0" }}>💡 Prijedlog Claudea: {it.suggested ? <b>{it.suggested} bodova</b> : <b>bez prijedloga bodova</b>}{it.note ? ` – ${it.note}` : ""}</p>}
          {it.examples.length > 0 && <p className="mut" style={{ margin: "4px 0" }}>Za usporedbu: {it.examples.map((e) => `${e.km} ${e.display}`).join(" · ")}</p>}
          <div className="inline">
            <select value={pick[it.id] ?? it.suggested ?? 300} onChange={(e) => setPick({ ...pick, [it.id]: Number(e.target.value) })} aria-label="Bodovi" style={{ width: "auto", padding: 8, fontSize: 16 }}>
              {[20, 40, 80, 120, 160, 200, 300].map((k) => <option key={k} value={k}>{k} bodova</option>)}
            </select>
            <button className="small" disabled={busy} onClick={() => act(it.id, "approve", undefined, pick[it.id] ?? it.suggested ?? 300)}>Odobri s {pick[it.id] ?? it.suggested ?? 300} bodova</button>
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
        </>
      )}
    </main>
  );
}
