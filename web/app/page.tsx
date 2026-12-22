"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { readCache, writeCache } from "@/lib/clientCache";

type GS = { state: "new" | "playing" | "done"; text: string };
type Hub = { finale: GS; karijera: GS; igrac: GS; bingo: GS; doneCount: number };
type Me = { name: string | null; avatar: string | null };

const GAMES: { key: keyof Omit<Hub, "doneCount">; href: string; ic: string; title: string; desc: string; tag: string; hue: string }[] = [
  { key: "finale", href: "/finale", ic: "🏆", title: "Do finala", desc: "8 pitanja u 25 sekundi. Što je odgovor rjeđi, to dalje stižeš do finala Lige prvaka.", tag: "8 pitanja · 3 min", hue: "150" },
  { key: "karijera", href: "/karijera", ic: "🧭", title: "Pogodi karijeru", desc: "Klubovi kroz karijeru, od prvog do zadnjeg. Tko je igrač? Svaki promašaj otkriva novi klub.", tag: "6 pokušaja · 2 min", hue: "200" },
  { key: "igrac", href: "/igrac", ic: "🕵️", title: "Pogodi igrača", desc: "Tajni nogometaš dana. Tragovi (država, godište, klubovi) otkrivaju se uz svaki promašaj.", tag: "6 pokušaja · 2 min", hue: "280" },
  { key: "bingo", href: "/bingo", ic: "🎯", title: "Nogometni bingo", desc: "Mreža 3×3: u svako polje upiši igrača koji je igrao za klub i dolazi iz države.", tag: "9 polja · 5 min", hue: "40" },
];
const SOON = [
  { ic: "📈", t: "Tko je stariji?", d: "Dva igrača, jedan klik. Koliko dugo možeš u nizu?" },
  { ic: "🏟️", t: "Pogodi stadion", d: "Stadion po opisu i kapacitetu." },
  { ic: "🔁", t: "Transferi", d: "Iz kojeg kluba u koji, i za koliko?" },
  { ic: "🌍", t: "Poredaj po godinama", d: "Poredaj trofeje i događaje kronološki." },
];

function untilMidnight() {
  const z = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Zagreb" }));
  const n = new Date(z); n.setHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((n.getTime() - z.getTime()) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function Home() {
  const [hub, setHub] = useState<Hub | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState("");
  const [clock, setClock] = useState("");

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
    const ch = readCache<Hub>("hub"), cm = readCache<Me>("me");
    if (ch) setHub(ch);
    if (cm) setMe(cm);
    fetch("/api/hub", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!j.error) { setHub(j); writeCache("hub", j); } }).catch(() => {});
    fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then((j: Me) => { setMe(j); writeCache("me", j); }).catch(() => {});
    setClock(untilMidnight());
    const t = setInterval(() => setClock(untilMidnight()), 1000);
    return () => clearInterval(t);
  }, []);

  const done = hub?.doneCount ?? 0;
  const R = 26, C = 2 * Math.PI * R;

  return (
    <main>
      <section className="hero">
        <div>
          <p className="eyebrow">Dnevne nogometne igre</p>
          <h1>Danas te čeka <span>{GAMES.length} igre</span></h1>
          <p className="sub">Nova pitanja, igrači i mreže izlaze svaki dan u ponoć. Dijeli rezultat s prijateljima i penji se na ljestvicama.</p>
        </div>
        <div className="ring" aria-label={`Odigrano ${done} od ${GAMES.length}`}>
          <svg viewBox="0 0 64 64" width="84" height="84">
            <circle cx="32" cy="32" r={R} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="7" />
            <circle cx="32" cy="32" r={R} fill="none" stroke="var(--b)" strokeWidth="7" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - done / GAMES.length)} transform="rotate(-90 32 32)" style={{ transition: "stroke-dashoffset .6s", filter: "drop-shadow(0 0 6px rgba(52,232,160,.6))" }} />
          </svg>
          <b>{done}/{GAMES.length}</b>
          <span className="mut">odigrano</span>
        </div>
      </section>

      {notice && <div className="last" role="status">{notice}</div>}

      <div className="games">
        {GAMES.map((g, i) => {
          const s = hub?.[g.key];
          return (
            <Link key={g.key} href={g.href} className={"gcard" + (s?.state === "done" ? " done" : "")} style={{ ["--h" as string]: g.hue, animationDelay: `${i * 60}ms` }}>
              <span className="gic">{g.ic}</span>
              <span className="gt">{g.title}</span>
              <span className="gd">{g.desc}</span>
              <span className="gf">
                <span className="tag">{g.tag}</span>
                <span className={"st " + (s?.state ?? "new")}>{s?.state === "done" ? "✓ " : ""}{s?.text ?? "…"}</span>
              </span>
              <span className="go">{s?.state === "done" ? "Pogledaj rezultat" : s?.state === "playing" ? "Nastavi" : "Igraj"} →</span>
            </Link>
          );
        })}
      </div>

      <p className="mut next">Nove igre za <b style={{ fontVariantNumeric: "tabular-nums", color: "var(--fg)" }}>{clock || "--:--:--"}</b></p>

      <h2 className="sec">Uskoro</h2>
      <div className="soon">
        {SOON.map((s) => (
          <div key={s.t} className="scard"><span className="gic">{s.ic}</span><b>{s.t}</b><span className="mut">{s.d}</span><i>Uskoro</i></div>
        ))}
      </div>

      <Link href="/profil" className="card prof-link" style={{ marginTop: 22 }}>
        <span className="avatar" style={{ width: 52, height: 52, fontSize: 28, borderRadius: 16 }} aria-hidden>{me?.avatar ?? "👤"}</span>
        <span style={{ flex: 1 }}><b>{me?.name ?? "Tvoj profil"}</b><br /><span className="mut">Promijeni ime i avatar, pogledaj statistiku, prijava i račun</span></span>
        <span aria-hidden style={{ color: "var(--b)", fontWeight: 800 }}>→</span>
      </Link>
      <p className="mut fine"><Link href="/privatnost">Pravila privatnosti</Link></p>
    </main>
  );
}
