"use client";
import NewRound from "../NewRound";
import { useCallback, useEffect, useRef, useState } from "react";

type LogItem = { category: string; input: string | null; status: string; km: number; answer: string | null };
type State = {
  pos: number; total: number; category: string | null; secondsLeft: number; finished: boolean;
  totalKm: number; goalKm: number; secondsPerQ: number; streak: number; log: LogItem[];
};
type Result = { status: string; km: number; answer: string | null; transport: string; totalKm: number };
type Board = { top: { place: number; name: string; km: number; me: boolean }[]; players: number; mine: { place: number; total_km: number } | null };
type PointsRow = { id: string; display: string; km: number; percent: number; hits: number; mine: boolean };
type PointsCat = { category: string; mine: { input: string | null; status: string; km: number } | null; top: PointsRow[]; total: number };
type League = { code: string; name: string; members: number; today: { place: number; name: string; km: number }[] };

const STATIONS = ["Amateri", "Županijska", "2. liga", "1. liga", "Liga prvaka"];
const TIERS = [0, 0.25, 0.55, 0.8, 1];
const ICON: Record<string, string> = { pješice: "🚶", bicikl: "🚲", auto: "🚗", vlak: "🚆", avion: "✈️", helikopter: "🚁", stoji: "⏸️" };

function tier(km: number, goal: number) {
  const r = km / goal;
  let t = 0;
  TIERS.forEach((x, i) => { if (r >= x) t = i; });
  return STATIONS[t];
}

function describe(r: Result) {
  switch (r.status) {
    case "matched": return `${ICON[r.transport] ?? ""} ${r.answer ?? ""}: +${r.km}`;
    case "pending": return `Novi odgovor, privremeno +${r.km} (provjerit ćemo ga)`;
    case "late": return "Prekasno, 0 koraka";
    case "empty": return "Bez odgovora, 0 koraka";
    default: return "Odgovor nije prihvaćen, 0 koraka";
  }
}

async function api<T>(url: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const r = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as T };
}

export default function Home() {
  const [state, setState] = useState<State | null>(null);
  const [name, setName] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [notice, setNotice] = useState("");
  const [answer, setAnswer] = useState("");
  const [left, setLeft] = useState(0);
  const [last, setLast] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const deadline = useRef(0);
  const posRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const apply = useCallback((s: State) => {
    setState(s);
    posRef.current = s.pos;
    deadline.current = Date.now() + s.secondsLeft * 1000;
    setLeft(s.secondsLeft);
    setAnswer("");
  }, []);

  useEffect(() => {
    const a = new URLSearchParams(window.location.search).get("auth");
    if (a) {
      const t: Record<string, string> = {
        ok: "Prijavljen/a si. Tvoj napredak i lige vežu se uz Google račun.",
        cancelled: "Prijava je otkazana.",
        unverified: "Google račun nema potvrđenu e-adresu.",
        unavailable: "Prijava Googlom trenutno nije uključena.",
        failed: "Prijava nije uspjela. Pokušaj ponovno.",
      };
      setNotice(t[a] ?? "");
      window.history.replaceState(null, "", window.location.pathname);
    }
    api<{ me: { display_name: string; signedIn: boolean }; googleEnabled: boolean; state: State }>("/api/play/start", {}).then((r) => {
      if (!r.ok) { setError("Igra trenutno nije dostupna. Pokušaj ponovno kasnije."); return; }
      setName(r.data.me.display_name);
      setSignedIn(r.data.me.signedIn);
      setGoogleEnabled(r.data.googleEnabled);
      apply(r.data.state);
    });
  }, [apply]);

  const newRound = useCallback(async () => {
    const r = await api<{ state: State }>("/api/play/start", { fresh: true });
    if (r.ok) { setLast(null); setError(""); apply(r.data.state); }
  }, [apply]);

  const submit = useCallback(async (text: string) => {
    if (busy || !state || state.finished) return;
    setBusy(true); setError("");
    const r = await api<{ result?: Result; state?: State; error?: string }>("/api/play/answer", { pos: posRef.current, answer: text });
    setBusy(false);
    if (r.ok && r.data.result && r.data.state) {
      setLast(r.data.result);
      apply(r.data.state);
      setTimeout(() => inputRef.current?.focus(), 0);
    } else if (r.status === 409 && r.data.state) {
      apply(r.data.state);
    } else {
      setError(r.status === 429 ? "Previše zahtjeva, pričekaj trenutak." : "Slanje nije uspjelo, pokušaj ponovno.");
    }
  }, [busy, state, apply]);

  useEffect(() => {
    if (!state || state.finished) return;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setLeft(s);
      if (s <= 0) { clearInterval(t); void submit(inputRef.current?.value ?? ""); }
    }, 250);
    return () => clearInterval(t);
  }, [state, submit]);

  if (!state) return <main><h1>Do <span>finala</span> ⚽</h1><p className="sub">{error || "Učitavam…"}</p></main>;

  async function deleteAccount() {
    if (!window.confirm("Trajno obrisati račun i sve tvoje podatke (partije, odgovore, lige)? Ovo se ne može poništiti.")) return;
    const r = await api("/api/me/delete", { confirm: true });
    if (r.ok) window.location.reload(); else setError("Brisanje nije uspjelo. Pokušaj ponovno.");
  }

  async function logout() {
    await api("/api/auth/logout", {});
    window.location.reload();
  }

  const pct = Math.min(state.totalKm, state.goalKm) / state.goalKm;
  const x = 20 + pct * 360;

  return (
    <main>
      <h1>Do <span>finala</span></h1>
      <NewRound onNew={newRound} />
      <p className="sub">Dnevna igra: {state.total} pitanja, po jedan odgovor. Što je odgovor rjeđi, to dalje stižeš.</p>

      {notice && <div className="last" role="status">{notice}</div>}
      {(signedIn || googleEnabled) && (
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="mut">{signedIn ? <>Prijavljen/a kao <b>{name}</b></> : "Igraš kao gost"}</span>
          {signedIn ? (
            <button className="small alt" onClick={logout}>Odjava</button>
          ) : (
            <a className="linkbtn" href="/api/auth/google">Prijavi se Googlom</a>
          )}
        </div>
      )}

      <div className="cols">
      <div className="card">
        <svg viewBox="0 0 400 50" width="100%" role="img" aria-label="Staza napretka">
          <line x1="20" y1="25" x2="380" y2="25" stroke="var(--line)" strokeWidth="4" strokeLinecap="round" />
          <line x1="20" y1="25" x2={x} y2="25" stroke="var(--b)" strokeWidth="4" strokeLinecap="round" />
          {TIERS.map((t, i) => <circle key={i} cx={20 + t * 360} cy="25" r="6" fill={pct >= t ? "var(--b)" : "var(--line)"} />)}
          <circle cx={x} cy="25" r="10" fill="var(--a)" stroke="var(--card)" strokeWidth="3" />
        </svg>
        <div className="stations">{STATIONS.map((s) => <span key={s}>{s}</span>)}</div>
        <div className="row" style={{ marginTop: 8 }}>
          <b>{Math.min(state.totalKm, state.goalKm)} / {state.goalKm} koraka</b>
          <span className="mut">{tier(state.totalKm, state.goalKm)}{state.streak > 0 ? ` · 🔥 ${state.streak}` : ""}</span>
        </div>
      </div>

      {!state.finished ? (
        <div className="card">
          <div className="row"><span className="mut">Pitanje {state.pos} / {state.total}</span><span className="timer" aria-live="off">{left}</span></div>
          <div className="cat">{state.category}</div>
          <div className="bar"><i style={{ width: `${(left / state.secondsPerQ) * 100}%` }} /></div>
          {last && <div className="last">Prethodno: <b>{describe(last)}</b></div>}
          <form onSubmit={(e) => { e.preventDefault(); void submit(answer); }}>
            <input ref={inputRef} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Upiši odgovor…" aria-label="Odgovor" autoComplete="off" autoCapitalize="none" maxLength={80} autoFocus />
            <button disabled={busy}>{state.pos === state.total ? "Završi" : "Potvrdi"}</button>
          </form>
          {error && <div className="err">{error}</div>}
        </div>
      ) : (
        <End state={state} name={name} setName={setName} />
      )}
      <Leagues />
      </div>
      <p className="mut fine">
        <a href="/privatnost">Pravila privatnosti</a> · <button className="linklike" onClick={deleteAccount}>Obriši moj račun</button>
      </p>
    </main>
  );
}

function End({ state, name, setName }: { state: State; name: string; setName: (n: string) => void }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [copied, setCopied] = useState(false);
  const [edit, setEdit] = useState(name);
  const [msg, setMsg] = useState("");

  const load = useCallback(() => { api<Board>("/api/leaderboard").then((r) => r.ok && setBoard(r.data)); }, []);
  useEffect(load, [load]);

  const reached = state.totalKm >= state.goalKm;
  const share = `Do finala ⚽ ${Math.min(state.totalKm, state.goalKm)}/${state.goalKm} koraka – ${tier(state.totalKm, state.goalKm)}${state.streak > 0 ? ` 🔥${state.streak}` : ""}`;

  async function rename() {
    const r = await api<{ name?: string; error?: string }>("/api/me", { name: edit });
    if (r.ok && r.data.name) { setName(r.data.name); setMsg("Ime spremljeno."); load(); } else setMsg(r.data.error ?? "Nije uspjelo.");
  }

  return (
    <>
      <div className="card">
        <p className="mut" style={{ margin: 0 }}>Tvoj rezultat danas</p>
        <p className="big">{state.totalKm} koraka</p>
        <p>{reached ? "Igraš finale Lige prvaka! 🏆" : `Do finala ti je ostalo ${state.goalKm - state.totalKm} koraka. Stigao/la si do: ${tier(state.totalKm, state.goalKm)}.`}</p>
        <ul className="list">
          {state.log.map((l, i) => (
            <li key={i}><span>{l.category}: {l.input || "—"}</span><b>+{l.km}</b></li>
          ))}
        </ul>
        <button onClick={() => { void navigator.clipboard?.writeText(share).then(() => setCopied(true)); }}>{copied ? "Kopirano ✓" : "Kopiraj rezultat"}</button>
        <p className="mut" style={{ marginTop: 12 }}>Nova pitanja izlaze u ponoć (po hrvatskom vremenu).</p>
      </div>

      <Points />

      <div className="card">
        <h2>Današnja ljestvica {board ? `(${board.players} igrača)` : ""}</h2>
        <ul className="list">
          {board?.top.map((t) => <li key={t.place + t.name} className={t.me ? "me" : ""}><span>{t.place}. {t.name}</span><b>{t.km}</b></li>)}
        </ul>
        {board?.mine && board.mine.place > 10 && <p className="mut">Tvoje mjesto: {board.mine.place}.</p>}
        <div className="inline">
          <input value={edit} onChange={(e) => setEdit(e.target.value)} aria-label="Tvoje ime" maxLength={24} />
          <button className="small alt" onClick={rename}>Promijeni ime</button>
        </div>
        {msg && <p className="mut">{msg}</p>}
      </div>
    </>
  );
}

function Points() {
  const [cats, setCats] = useState<PointsCat[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [more, setMore] = useState<Record<number, boolean>>({});
  useEffect(() => { api<{ categories: PointsCat[] }>("/api/play/answers").then((r) => r.ok && setCats(r.data.categories)); }, []);
  if (!cats) return null;
  return (
    <div className="card">
      <h2>Odgovori i bodovi</h2>
      <p className="mut" style={{ marginTop: 0 }}>Koliko koraka nosi koji odgovor. Što je odgovor rjeđi među igračima, to je veći skok.</p>
      {cats.map((c, i) => (
        <div key={c.category} className="pts">
          <button className="linklike pts-head" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
            <span>{open === i ? "▾" : "▸"} {c.category}</span>
            <b>{c.mine && c.mine.status !== "empty" && c.mine.status !== "late" ? `${c.mine.input}: +${c.mine.km}` : "bez odgovora"}</b>
          </button>
          {open === i && (
            <>
              <ul className="list">
                {c.top.slice(0, more[i] ? 25 : 10).map((r, k) => (
                  <li key={r.id} className={r.mine ? "me" : ""}>
                    <span>{k + 1}. {r.display}{r.mine ? " ← ti" : ""}</span>
                    <span className="mut">{r.percent}%</span>
                    <b>+{r.km}</b>
                  </li>
                ))}
              </ul>
              {!more[i] && c.top.length > 10 && <button className="small alt" onClick={() => setMore({ ...more, [i]: true })}>Prikaži još</button>}
              <p className="mut" style={{ marginBottom: 0 }}>Ukupno {c.total} poznatih odgovora; novi odgovori igrača dodaju se nakon provjere.</p>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function Leagues() {
  const [leagues, setLeagues] = useState<League[]>([]);
  const [code, setCode] = useState("");
  const [lname, setLname] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(() => { api<{ leagues: League[] }>("/api/leagues").then((r) => r.ok && setLeagues(r.data.leagues)); }, []);
  useEffect(load, [load]);

  async function create() {
    const r = await api<{ code?: string; error?: string }>("/api/leagues", { name: lname });
    if (r.ok) { setMsg(`Liga stvorena. Kod za prijatelje: ${r.data.code}`); setLname(""); load(); } else setMsg(r.data.error ?? "Nije uspjelo.");
  }
  async function join() {
    const r = await api<{ error?: string }>("/api/leagues/join", { code });
    if (r.ok) { setMsg("Pridružio/la si se ligi."); setCode(""); load(); } else setMsg(r.data.error ?? "Nije uspjelo.");
  }

  return (
    <div className="card">
      <h2>Lige s prijateljima</h2>
      {leagues.map((l) => (
        <div key={l.code} style={{ marginBottom: 12 }}>
          <div className="row"><b>{l.name}</b><span className="mut">kod {l.code} · {l.members} članova</span></div>
          <ul className="list">{l.today.map((t) => <li key={t.name + t.place}><span>{t.place}. {t.name}</span><b>{t.km}</b></li>)}</ul>
          {l.today.length === 0 && <p className="mut">Danas još nitko nije završio.</p>}
        </div>
      ))}
      <div className="inline"><input value={lname} onChange={(e) => setLname(e.target.value)} placeholder="Naziv nove lige" maxLength={40} /><button className="small" onClick={create}>Stvori</button></div>
      <div className="inline"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Kod lige" maxLength={12} /><button className="small alt" onClick={join}>Pridruži se</button></div>
      {msg && <p className="mut">{msg}</p>}
    </div>
  );
}
