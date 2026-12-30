"use client";
import AdminInstall from "./AdminInstall";
import { useCallback, useEffect, useState } from "react";
import { tagLabel } from "@/lib/tags";

type Item = { id: string; display: string; hits: number; category: string; edition: string; similar: { id: string; display: string }[]; suggested: number | null; note: string | null; examples: { km: number; display: string }[] };
type Stats = { users: number; plays: number; finished: number; pending: number };

type AnsRow = { id: string; display: string; hits: number; prior: number; km: number; percent: number };

const TIER_LIST = [20, 40, 80, 120, 160, 200, 300];

// Ručno uređivanje ljestvice: odgovore povlačiš (ili strelicama) između razina bodova pa spremiš.
function TierEditor({ slug, rows, onMsg, onSaved }: { slug: string; rows: AnsRow[]; onMsg: (m: string) => void; onSaved: () => void }) {
  const orig = Object.fromEntries(rows.map((r) => [r.id, r.km]));
  const [asg, setAsg] = useState<Record<string, number>>(orig);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const changed = rows.filter((r) => asg[r.id] !== orig[r.id]).length;
  const empty = TIER_LIST.filter((t) => !rows.some((r) => asg[r.id] === t));
  const move = (id: string, d: number) => setAsg((a) => {
    const i = TIER_LIST.indexOf(a[id]) + d;
    return i < 0 || i >= TIER_LIST.length ? a : { ...a, [id]: TIER_LIST[i] };
  });

  async function save() {
    setBusy(true); onMsg("");
    const r = await fetch("/api/admin/answers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category: slug, assign: asg }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { onMsg(d.error ?? "Spremanje nije uspjelo."); return; }
    onMsg("Ljestvica je spremljena.");
    onSaved();
  }

  return (
    <div style={{ marginTop: 12 }}>
      <p className="mut" style={{ marginTop: 0 }}>Povuci igrača u drugu razinu ili koristi strelice ◀ ▶. Pogoci igrača se ne brišu; promjena vrijedi odmah nakon spremanja.</p>
      {TIER_LIST.map((t) => {
        const items = rows.filter((r) => asg[r.id] === t);
        return (
          <div key={t}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (drag) setAsg((a) => ({ ...a, [drag]: t })); setDrag(null); }}
            style={{ border: "1px dashed var(--line, #444)", borderRadius: 10, padding: 8, marginBottom: 8, minHeight: 44 }}>
            <b>{t} bodova</b> <span className="mut">({items.length})</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              {items.map((r) => (
                <span key={r.id} draggable onDragStart={() => setDrag(r.id)}
                  style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: 8, background: asg[r.id] !== orig[r.id] ? "rgba(255,200,0,.2)" : "rgba(255,255,255,.08)", cursor: "grab", fontSize: 14 }}>
                  <button type="button" className="small alt" aria-label="Niža razina" onClick={() => move(r.id, -1)} style={{ padding: "0 6px" }}>◀</button>
                  {r.display}
                  <button type="button" className="small alt" aria-label="Viša razina" onClick={() => move(r.id, 1)} style={{ padding: "0 6px" }}>▶</button>
                </span>
              ))}
            </div>
          </div>
        );
      })}
      {empty.length > 0 && <p className="mut">Pazi: nema nijednog odgovora na {empty.join(", ")} (pravilo je da svaka razina ima barem jedan).</p>}
      <div className="inline">
        <button className="small" disabled={busy || changed === 0} onClick={save}>{busy ? "Spremam…" : `Spremi ljestvicu${changed ? ` (${changed} promjena)` : ""}`}</button>
        <button className="small alt" disabled={busy || changed === 0} onClick={() => setAsg(orig)}>Poništi</button>
      </div>
    </div>
  );
}

function Lists({ onMsg }: { onMsg: (m: string) => void }) {
  const [cats, setCats] = useState<{ slug: string; name: string; n: number; game_date: string | null }[]>([]);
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
        {[...new Set(cats.filter((c) => c.game_date).map((c) => c.game_date as string))].sort().map((d) => (
          <optgroup key={d} label={"Igra " + d.slice(8) + "." + d.slice(5, 7) + "."}>
            {cats.filter((c) => c.game_date === d).map((c) => <option key={c.slug} value={c.slug}>{c.name} ({c.n})</option>)}
          </optgroup>
        ))}
        <optgroup label="Ostale kategorije">
          {cats.filter((c) => !c.game_date).map((c) => <option key={c.slug} value={c.slug}>{c.name} ({c.n})</option>)}
        </optgroup>
      </select>
      {rows.length > 0 && <TierEditor key={sel + rows.length} slug={sel} rows={rows} onMsg={onMsg} onSaved={() => void pick(sel)} />}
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


type PP = { id: number; name: string; country: string };
const PG: Record<string, string> = { karijera: "🧭 Pogodi karijeru", igrac: "🕵️ Pogodi igrača" };


type UserRow = { id: string; name: string; google: boolean; finale?: { km: number; done: boolean }; karijera?: { won: boolean; done: boolean; n: number }; igrac?: { won: boolean; done: boolean; n: number }; box?: { score: number; done: boolean }; kviz?: { league: string; done: boolean }[] };
function DayUsers() {
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());
  const [date, setDate] = useState(today());
  const [data, setData] = useState<{ total: number; registered: number; items: UserRow[] } | null>(null);
  const load = useCallback(async () => { const r = await fetch("/api/admin/users?date=" + date, { cache: "no-store" }); if (r.ok) setData(await r.json()); }, [date]);
  useEffect(() => { void load(); }, [load]);
  const shift = (n: number) => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); setDate(d.toISOString().slice(0, 10)); };
  const mark = (done: boolean) => (done ? "" : " (u tijeku)");
  const [tmsg, setTmsg] = useState("");
  async function resetMine() {
    if (!window.confirm("Obrisati tvoju današnju partiju Do finala (iz ovog preglednika) da je možeš ponovno odigrati?")) return;
    const r = await fetch("/api/admin/test-reset", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setTmsg(r.ok ? (j.deleted ? "Obrisano. Otvori /finale i igraj ispočetka." : "Danas nemaš partiju, možeš odmah igrati.") : (j.error ?? "Greška"));
    void load();
  }
  return (
    <div className="card">
      <h2>Test</h2>
      <p className="mut">Ponovno igranje Do finala radi testiranja (briše samo tvoju današnju partiju iz ovog preglednika).</p>
      <button className="small alt" style={{ width: "auto" }} onClick={() => void resetMine()}>Resetiraj moju današnju partiju</button>
      {tmsg && <p className="mut" role="status">{tmsg}</p>}
      <h2 style={{ marginTop: 20 }}>Tko je igrao</h2>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button className="small alt" style={{ width: "auto" }} onClick={() => shift(-1)}>◀</button>
        <input type="date" style={{ width: "auto" }} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button className="small alt" style={{ width: "auto" }} onClick={() => shift(1)}>▶</button>
        <button className="small alt" style={{ width: "auto" }} onClick={() => void load()}>Osvježi</button>
      </div>
      {data && <p className="mut">Ukupno igrača: <b>{data.total}</b> (prijavljenih Googlom: {data.registered}, gostiju: {data.total - data.registered})</p>}
      {data && !data.items.length && <p className="mut">Nitko nije igrao tog dana.</p>}
      {data && data.items.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr style={{ textAlign: "left" }}><th>Igrač</th><th>Do finala</th><th>Karijera</th><th>Igrač</th><th>Box2Box</th><th>Kviz</th></tr></thead>
            <tbody>
              {data.items.map((u) => (
                <tr key={u.id} style={{ borderTop: "1px solid rgba(255,255,255,.1)" }}>
                  <td>{u.name || "—"} <span className="mut">{u.google ? "Google" : "gost"}</span></td>
                  <td>{u.finale ? `${u.finale.km}${mark(u.finale.done)}` : "—"}</td>
                  <td>{u.karijera ? `${u.karijera.won ? "pogođeno" : u.karijera.done ? "nije" : "u tijeku"} (${u.karijera.n})` : "—"}</td>
                  <td>{u.igrac ? `${u.igrac.won ? "pogođeno" : u.igrac.done ? "nije" : "u tijeku"} (${u.igrac.n})` : "—"}</td>
                  <td>{u.box ? `${u.box.score}${mark(u.box.done)}` : "—"}</td>
                  <td>{u.kviz?.length ? u.kviz.map((k) => k.league.toUpperCase() + (k.done ? "" : "…")).join(", ") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

type LeagueRow = { id: string; code: string; name: string; owner: string; owner_google: boolean; created: string; members: number; names: string[] };
function Leagues() {
  const [data, setData] = useState<{ total: number; items: LeagueRow[] } | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/leagues", { cache: "no-store" });
    if (r.ok) { setData(await r.json()); setErr(""); } else setErr("Greška pri učitavanju liga.");
  }, []);
  useEffect(() => { void load(); }, [load]);
  return (
    <div className="card">
      <h2>Lige</h2>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button className="small alt" style={{ width: "auto" }} onClick={() => void load()}>Osvježi</button>
      </div>
      {err && <p className="err">{err}</p>}
      {data && <p className="mut">Ukupno liga: <b>{data.total}</b>{data.total > data.items.length ? ` (prikazano ${data.items.length})` : ""}</p>}
      {data && !data.items.length && <p className="mut">Još nema napravljenih liga.</p>}
      {data && data.items.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr style={{ textAlign: "left" }}><th>Liga</th><th>Kod</th><th>Vlasnik</th><th>Članova</th><th>Napravljena</th><th>Članovi</th></tr></thead>
            <tbody>
              {data.items.map((l) => (
                <tr key={l.id} style={{ borderTop: "1px solid rgba(255,255,255,.1)", verticalAlign: "top" }}>
                  <td><b>{l.name}</b></td>
                  <td><code>{l.code}</code></td>
                  <td>{l.owner} <span className="mut">{l.owner_google ? "Google" : "gost"}</span></td>
                  <td>{l.members}</td>
                  <td>{l.created}</td>
                  <td className="mut">{l.names.join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PlayerPicks() {
  const tomorrow = () => { const d = new Date(Date.now() + 86400000); return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(d); };
  const [date, setDate] = useState(tomorrow());
  const [data, setData] = useState<{ pick: { game: string; id: number; name: string; country: string; clubs: string[]; chosen: boolean }[]; upcoming: { game: string; date: string; name: string; country: string }[] } | null>(null);
  const [term, setTerm] = useState<Record<string, string>>({});
  const [found, setFound] = useState<Record<string, PP[]>>({});
  const [err, setErr] = useState("");
  const load = useCallback(async () => { const r = await fetch("/api/admin/players?date=" + date, { cache: "no-store" }); if (r.ok) setData(await r.json()); }, [date]);
  useEffect(() => { void load(); }, [load]);

  async function search(game: string, v: string) {
    setTerm((t) => ({ ...t, [game]: v }));
    if (v.trim().length < 2) { setFound((f) => ({ ...f, [game]: [] })); return; }
    const r = await fetch("/api/admin/players?search=" + encodeURIComponent(v), { cache: "no-store" });
    if (r.ok) { const d = await r.json(); setFound((f) => ({ ...f, [game]: d.items })); }
  }
  async function set(game: string, playerId: number) {
    setErr("");
    const r = await fetch("/api/admin/players", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game, date, playerId }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setErr(d.error ?? "Nije uspjelo."); else { setTerm((t) => ({ ...t, [game]: "" })); setFound((f) => ({ ...f, [game]: [] })); }
    void load();
  }
  async function clear(game: string, d: string) {
    await fetch("/api/admin/players", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game, date: d }) });
    void load();
  }
  return (
    <>
      <div className="card">
        <h2>Igrač dana</h2>
        <p className="mut" style={{ marginTop: 0 }}>Odaberi datum (od sutra) i igrača za „Pogodi karijeru” i „Pogodi igrača”. Bez odabira igrač je nasumičan. Ista osoba ne može biti u obje igre istog dana.</p>
        <label className="mut" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>Datum:
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: "auto" }} />
        </label>
        {err && <div className="err">{err}</div>}
        {["karijera", "igrac"].map((g) => {
          const p = data?.pick.find((x) => x.game === g);
          return (
            <div key={g} style={{ marginTop: 14 }}>
              <b>{PG[g]}</b>
              <div className="mut">{p ? <>{p.chosen ? "Odabrano: " : "Nasumično bi bio: "}<b style={{ color: "var(--fg)" }}>{p.name}</b> ({p.country})</> : "…"}</div>
              <input value={term[g] ?? ""} onChange={(e) => void search(g, e.target.value)} placeholder="Traži igrača po imenu…" aria-label={"Traži igrača: " + PG[g]} style={{ marginTop: 6 }} />
              {(found[g] ?? []).length > 0 && (
                <ul className="list">
                  {found[g].map((f) => <li key={f.id}><span>{f.name} <span className="mut">· {f.country}</span></span><button className="small" onClick={() => void set(g, f.id)}>Postavi za {date}</button></li>)}
                </ul>
              )}
              {p?.chosen && <button className="small alt" style={{ marginTop: 8 }} onClick={() => void clear(g, date)}>Ukloni odabir (vrati na nasumično)</button>}
            </div>
          );
        })}
      </div>
      <div className="card">
        <h2>Raspored igrača</h2>
        {data && data.upcoming.length === 0 && <p className="mut">Nema unaprijed odabranih igrača.</p>}
        <ul className="list">
          {data?.upcoming.map((u) => (
            <li key={u.game + u.date}><span>{u.date} · {PG[u.game]} · <b>{u.name}</b> <span className="mut">({u.country})</span></span>
              {u.date > new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date()) && <button className="small alt" onClick={() => void clear(u.game, u.date)}>Ukloni</button>}</li>
          ))}
        </ul>
      </div>
    </>
  );
}

type BC = { kind: "club" | "country" | "tag"; value: string };
type BInfo = { counts: number[]; examples: string[][]; solvable: boolean };

function BingoGrid() {
  const tomorrow = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date(Date.now() + 86400000));
  const empty = (): BC[] => [{ kind: "club", value: "" }, { kind: "club", value: "" }, { kind: "club", value: "" }];
  const [date, setDate] = useState(tomorrow());
  const [rows, setRows] = useState<BC[]>(empty());
  const [cols, setCols] = useState<BC[]>([{ kind: "country", value: "" }, { kind: "club", value: "" }, { kind: "club", value: "" }]);
  const [opt, setOpt] = useState<{ clubs: { v: string; n: number }[]; countries: { v: string; n: number }[]; tags: { v: string; n: number }[] } | null>(null);
  const [up, setUp] = useState<{ date: string; grid: { rows: BC[]; cols: BC[] } }[]>([]);
  const [info, setInfo] = useState<BInfo | null>(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const r = await fetch("/api/admin/bingo", { cache: "no-store" }); if (r.ok) { const d = await r.json(); setOpt(d.options); setUp(d.upcoming); } }, []);
  useEffect(() => { void load(); }, [load]);
  const cur = up.find((u) => u.date === date);

  async function send(preview: boolean) {
    setBusy(true); setErr(""); setOk("");
    const r = await fetch("/api/admin/bingo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, rows, cols, preview }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (d.counts) setInfo(d as BInfo); else setInfo(null);
    if (!r.ok) { setErr(d.error ?? "Nije uspjelo."); return; }
    if (d.saved) { setOk(`Mreža je spremljena za ${date}.`); void load(); }
  }
  async function del(d: string) {
    await fetch("/api/admin/bingo", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: d }) });
    void load();
  }
  const slot = (list: BC[], set: (x: BC[]) => void, i: number, label: string) => (
    <div className="inline" key={label + i} style={{ marginTop: 6 }}>
      <span className="mut" style={{ minWidth: 70 }}>{label} {i + 1}</span>
      <select value={list[i].kind} onChange={(e) => set(list.map((c, j) => (j === i ? { kind: e.target.value as BC["kind"], value: "" } : c)))} aria-label="Vrsta" style={{ width: "auto", padding: 8, fontSize: 16 }}>
        <option value="club">Klub</option><option value="country">Država</option><option value="tag">Osvojeno / nagrada</option>
      </select>
      {list[i].kind === "tag" ? (
        <select value={list[i].value} onChange={(e) => set(list.map((c, j) => (j === i ? { ...c, value: e.target.value } : c)))} aria-label={label + " " + (i + 1)} style={{ width: "auto", padding: 8, fontSize: 16 }}>
          <option value="">— odaberi —</option>
          {opt?.tags.map((t) => <option key={t.v} value={t.v}>{tagLabel(t.v, "hr")} ({t.n})</option>)}
        </select>
      ) : <input list={list[i].kind === "club" ? "bclubs" : "bcountries"} value={list[i].value} onChange={(e) => set(list.map((c, j) => (j === i ? { ...c, value: e.target.value } : c)))} placeholder={list[i].kind === "club" ? "npr. Arsenal" : "npr. Brazil"} aria-label={label + " " + (i + 1)} />}
    </div>
  );
  const nm = (c: BC) => (c.kind === "club" ? "🛡️ " : c.kind === "tag" ? "🏅 " : "🌍 ") + (c.kind === "tag" ? tagLabel(c.value, "hr") : c.value);
  return (
    <>
      <div className="card">
        <h2>Bingo mreža dana</h2>
        <p className="mut" style={{ marginTop: 0 }}>Odaberi datum (od sutra) i 3 retka × 3 stupca uvjeta (klub, država ili oznaka poput Svjetski prvak, Zlatna lopta, najbolji strijelac lige; države kako se zovu u bazi, npr. Engleska, Brazil). U svako polje mora stati igrač koji zadovoljava oba uvjeta, a igrači se ne smiju ponavljati. Sustav to provjeri prije spremanja. Bez spremljene mreže dan dobiva nasumičnu.</p>
        <datalist id="bclubs">{opt?.clubs.map((c) => <option key={c.v} value={c.v}>{c.n} igrača</option>)}</datalist>
        <datalist id="bcountries">{opt?.countries.map((c) => <option key={c.v} value={c.v}>{c.n} igrača</option>)}</datalist>
        <label className="mut" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>Datum:
          <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setInfo(null); setOk(""); setErr(""); }} style={{ width: "auto" }} />
        </label>
        {cur && <p style={{ margin: "8px 0" }}>Za ovaj datum već je spremljena mreža: <b>{cur.grid.rows.map(nm).join(", ")}</b> × <b>{cur.grid.cols.map(nm).join(", ")}</b></p>}
        <h3 style={{ marginBottom: 0 }}>Retci</h3>
        {rows.map((_, i) => slot(rows, setRows, i, "Redak"))}
        <h3 style={{ marginBottom: 0 }}>Stupci</h3>
        {cols.map((_, i) => slot(cols, setCols, i, "Stupac"))}
        <div className="inline" style={{ marginTop: 12 }}>
          <button className="small alt" disabled={busy} onClick={() => void send(true)}>Provjeri mrežu</button>
          <button className="small" disabled={busy} onClick={() => void send(false)}>Spremi za {date}</button>
        </div>
        {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
        {ok && <p style={{ marginTop: 8 }}>{ok}</p>}
        {info && (
          <table style={{ width: "100%", marginTop: 10, borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr><th />{cols.map((c, j) => <th key={j} style={{ textAlign: "left" }}>{nm(c)}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <th style={{ textAlign: "left" }}>{nm(r)}</th>
                  {[0, 1, 2].map((j) => <td key={j} style={{ padding: 4, verticalAlign: "top" }}><b>{info.counts[i * 3 + j]}</b> <span className="mut">{info.examples[i * 3 + j].join(", ")}</span></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="card">
        <h2>Raspored bingo mreža</h2>
        {up.length === 0 && <p className="mut">Nema unaprijed spremljenih mreža.</p>}
        <ul className="list">
          {up.map((u) => (
            <li key={u.date} style={{ display: "block" }}>
              <div className="row"><b>{u.date}</b>{u.date > new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date()) && <button className="small alt" onClick={() => void del(u.date)}>Ukloni</button>}</div>
              <div className="mut">Retci: {u.grid.rows.map(nm).join(", ")}<br />Stupci: {u.grid.cols.map(nm).join(", ")}</div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

const QL: Record<string, string> = { pl: "Premier liga", hnl: "HNL", bl: "Bundesliga", la: "La Liga", sa: "Serie A", cl: "Liga prvaka" };
type QItem = { id: number; league: string; question: string; options: string[]; correct: number; date: string | null };

function Quiz() {
  const [league, setLeague] = useState("pl");
  const [date, setDate] = useState("");
  const [text, setText] = useState("");
  const [prev, setPrev] = useState<{ question: string; options: string[]; correct: number; explanation: string | null }[] | null>(null);
  const [data, setData] = useState<{ summary: { league: string; pool: number; upcoming: number }[]; items: QItem[] } | null>(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const r = await fetch("/api/admin/quiz", { cache: "no-store" }); if (r.ok) setData(await r.json()); }, []);
  useEffect(() => { void load(); }, [load]);

  async function send(preview: boolean) {
    setBusy(true); setErr(""); setOk("");
    const r = await fetch("/api/admin/quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ league, date, text, preview }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error ?? "Nije uspjelo."); setPrev(null); return; }
    if (preview) { setPrev(d.items); return; }
    setOk(`Spremljeno ${d.saved} pitanja za ${QL[league]}` + (d.scheduled ? `, zakazano za ${d.scheduled}.` : " u zajednički fond."));
    setText(""); setPrev(null); void load();
  }
  async function del(id: number) {
    if (!window.confirm("Ukloniti ovo pitanje?")) return;
    await fetch("/api/admin/quiz", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    void load();
  }
  return (
    <>
      <div className="card">
        <h2>Dodaj kviz pitanja</h2>
        <p className="mut" style={{ marginTop: 0 }}>
          Pitanja odvoji praznim retkom. Prvi redak je pitanje, zatim 4 odgovora; točan označi zvjezdicom na početku retka. Redak koji počinje s <code>&gt;</code> je neobavezno objašnjenje. Redoslijed odgovora se promiješa pri spremanju.
        </p>
        <pre className="mut" style={{ whiteSpace: "pre-wrap", margin: "0 0 8px" }}>{"Tko je osvojio Ligu prvaka 2019.?\nManchester City\n*Liverpool\nTottenham\nChelsea\n> Liverpool je pobijedio Tottenham 2:0 u Madridu."}</pre>
        <div className="inline" style={{ flexWrap: "wrap" }}>
          <select value={league} onChange={(e) => setLeague(e.target.value)} aria-label="Liga" style={{ width: "auto", padding: 8, fontSize: 16 }}>
            {Object.entries(QL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <label className="mut" style={{ display: "flex", gap: 8, alignItems: "center" }}>Datum (neobavezno, najviše 6 po ligi i danu):
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: "auto" }} />
          </label>
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} aria-label="Pitanja" placeholder={"Pitanje?\n*Točan\nNetočan\nNetočan\nNetočan"} style={{ width: "100%", marginTop: 8, padding: 10, fontSize: 16, fontFamily: "inherit" }} />
        <div className="inline" style={{ marginTop: 10 }}>
          <button className="small alt" disabled={busy || !text} onClick={() => void send(true)}>Pregled</button>
          <button className="small" disabled={busy || !text} onClick={() => void send(false)}>Spremi pitanja</button>
        </div>
        {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
        {ok && <p style={{ marginTop: 8 }}>{ok}</p>}
        {prev && (
          <ul className="list">
            {prev.map((p, i) => <li key={i} style={{ display: "block" }}><b>{i + 1}. {p.question}</b><br /><span className="mut">{p.options.map((o, j) => (j === p.correct ? `✓ ${o}` : o)).join(" · ")}</span>{p.explanation && <><br /><span className="mut">{p.explanation}</span></>}</li>)}
          </ul>
        )}
      </div>
      <div className="card">
        <h2>Stanje po ligama</h2>
        <p className="mut" style={{ marginTop: 0 }}>Fond = pitanja bez datuma ili s prošlim datumom (koriste se kao nadopuna). Dnevni kviz ima 6 pitanja: prvo zakazana za taj dan, zatim nasumično iz fonda.</p>
        <ul className="list">
          {Object.entries(QL).map(([k, v]) => {
            const r = data?.summary.find((x) => x.league === k);
            return <li key={k}><span>{v}</span><span className="mut">{r?.pool ?? 0} u fondu · {r?.upcoming ?? 0} zakazanih unaprijed{(r?.pool ?? 0) < 6 ? " · ⚠️ premalo za pun kviz" : ""}</span></li>;
          })}
        </ul>
      </div>
      <div className="card">
        <h2>Pitanja</h2>
        {data && data.items.length === 0 && <p className="mut">Još nema pitanja.</p>}
        <ul className="list">
          {data?.items.map((it) => (
            <li key={it.id} style={{ display: "block" }}>
              <div className="row"><b>{QL[it.league]}{it.date ? ` · ${it.date}` : " · fond"}</b><button className="small alt" onClick={() => void del(it.id)}>Ukloni</button></div>
              <div>{it.question}</div>
              <div className="mut">{it.options.map((o, j) => (j === it.correct ? `✓ ${o}` : o)).join(" · ")}</div>
            </li>
          ))}
        </ul>
      </div>
    </>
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
  const [tab, setTab] = useState<"kategorije" | "odgovori" | "kviz" | "ljestvice" | "igraci" | "bingo" | "korisnici" | "lige">("kategorije");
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
  const [why, setWhy] = useState<Record<string, string>>({});
  const [fix, setFix] = useState<Record<string, string>>({});
  async function act(id: string, action: "approve" | "reject" | "merge", into?: string, km?: number, reason?: string, display?: string) {
    setBusy(true); setMsg("");
    const r = await fetch("/api/admin/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: Number(id), action, into: into ? Number(into) : undefined, km, reason, display }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) setMsg(d.error ?? "Nije uspjelo.");
    await load();
  }

  if (state === "loading") return <main><h1>Admin</h1><p className="sub">Učitavam…</p></main>;

  if (state === "login") return (
    <main>
      <h1>Admin</h1>
      <AdminInstall />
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
      <AdminInstall />
      {stats && <p className="sub">{stats.users} igrača · {stats.plays} partija ({stats.finished} završenih) · {stats.pending} na čekanju</p>}
      {msg && <div className="err">{msg}</div>}
      <div className="inline" style={{ marginBottom: 12 }} role="tablist">
        <button role="tab" aria-selected={tab === "kategorije"} className={"small" + (tab === "kategorije" ? "" : " alt")} onClick={() => setTab("kategorije")}>Dodaj kategoriju</button>
        <button role="tab" aria-selected={tab === "ljestvice"} className={"small" + (tab === "ljestvice" ? "" : " alt")} onClick={() => setTab("ljestvice")}>Ljestvice</button>
        <button role="tab" aria-selected={tab === "igraci"} className={"small" + (tab === "igraci" ? "" : " alt")} onClick={() => setTab("igraci")}>Igrači dana</button>
        <button role="tab" aria-selected={tab === "korisnici"} className={"small" + (tab === "korisnici" ? "" : " alt")} onClick={() => setTab("korisnici")}>Tko je igrao</button>
        <button role="tab" aria-selected={tab === "lige"} className={"small" + (tab === "lige" ? "" : " alt")} onClick={() => setTab("lige")}>Lige</button>
        <button role="tab" aria-selected={tab === "bingo"} className={"small" + (tab === "bingo" ? "" : " alt")} onClick={() => setTab("bingo")}>Bingo</button>
        <button role="tab" aria-selected={tab === "kviz"} className={"small" + (tab === "kviz" ? "" : " alt")} onClick={() => setTab("kviz")}>Kvizovi</button>
        <button role="tab" aria-selected={tab === "odgovori"} className={"small" + (tab === "odgovori" ? "" : " alt")} onClick={() => setTab("odgovori")}>Pristigli odgovori{stats ? ` (${stats.pending})` : ""}</button>
      </div>
      {tab === "kategorije" && (
        <>
          <AddCategory onDone={() => setCatKey((k) => k + 1)} />
          <Schedule cats={cats} />
        </>
      )}
      {tab === "ljestvice" && <Lists key={catKey} onMsg={setMsg} />}
      {tab === "kviz" && <Quiz />}
      {tab === "igraci" && <PlayerPicks />}
      {tab === "korisnici" && <DayUsers />}
      {tab === "lige" && <Leagues />}
      {tab === "bingo" && <BingoGrid />}
      {tab === "odgovori" && (
        <>
          <p className="mut">Odgovori koje su igrači prijavili na provjeru (0 bodova dok ih ne odobriš).</p>
      <datalist id="razlozi">
        <option value="Odgovor nije točan za ovu kategoriju." />
        <option value="Igrač nije igrao u traženoj sezoni ili ligi." />
        <option value="Odgovor je nejasan ili krivo napisan, pokušaj ga upisati točnije." />
        <option value="Odgovor ne postoji ili ga nismo uspjeli potvrditi." />
      </datalist>
      {items.length === 0 && <div className="card">Nema odgovora na čekanju. 🎉</div>}
      {items.map((it) => (
        <div className="card" key={it.id}>
          <div className="row"><b style={{ fontSize: 18 }}>{it.display}</b><span className="mut">{it.hits}× upisano</span></div>
          <div className="mut">{it.category} · {it.edition}</div>
          {(it.suggested || it.note) && <p style={{ margin: "6px 0" }}>💡 Prijedlog Claudea: {it.suggested ? <b>{it.suggested} bodova</b> : <b>bez prijedloga bodova</b>}{it.note ? ` – ${it.note}` : ""}</p>}
          {it.examples.length > 0 && <p className="mut" style={{ margin: "4px 0" }}>Za usporedbu: {it.examples.map((e) => `${e.km} ${e.display}`).join(" · ")}</p>}
          <label className="mut" style={{ display: "block", marginTop: 8 }}>Ispravan zapis (vidi se igračima):
            <input value={fix[it.id] ?? it.display} onChange={(e) => setFix({ ...fix, [it.id]: e.target.value })} maxLength={60} aria-label="Ispravan zapis odgovora" style={{ marginTop: 4 }} />
          </label>
          <div className="inline">
            <select value={pick[it.id] ?? it.suggested ?? 300} onChange={(e) => setPick({ ...pick, [it.id]: Number(e.target.value) })} aria-label="Bodovi" style={{ width: "auto", padding: 8, fontSize: 16 }}>
              {[20, 40, 80, 120, 160, 200, 300].map((k) => <option key={k} value={k}>{k} bodova</option>)}
            </select>
            <button className="small" disabled={busy} onClick={() => act(it.id, "approve", undefined, pick[it.id] ?? it.suggested ?? 300, undefined, fix[it.id] ?? it.display)}>Odobri s {pick[it.id] ?? it.suggested ?? 300} bodova</button>
            <button className="small alt" disabled={busy} onClick={() => act(it.id, "reject", undefined, undefined, why[it.id] ?? (it.suggested ? "" : it.note ?? ""))}>Odbij</button>
          </div>
          <input value={why[it.id] ?? (it.suggested ? "" : it.note ?? "")} onChange={(e) => setWhy({ ...why, [it.id]: e.target.value })} maxLength={300} aria-label="Objašnjenje za igrača" list="razlozi" placeholder="Objašnjenje koje vidi igrač ako odbiješ (neobavezno)" style={{ marginTop: 8 }} />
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
