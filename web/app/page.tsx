"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { readCache, writeCache } from "@/lib/clientCache";
import { useT } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/hr";
import GoogleButton from "./GoogleButton";
import InstallApp from "./InstallApp";
import GuestNudge from "./GuestNudge";

type GS = { state: "new" | "playing" | "done"; k: string; v?: Record<string, number> };
type Hub = { finale: GS; karijera: GS; igrac: GS; bingo: GS; kviz: GS; doneCount: number };
type Me = { name: string | null; avatar: string | null; signedIn?: boolean; googleEnabled?: boolean };
const WELCOME_KEY = "dn_welcome";

const GAMES: { key: keyof Omit<Hub, "doneCount">; href: string; ic: string; title: Key; desc: Key; tag: Key; hue: string }[] = [
  { key: "finale", href: "/finale", ic: "🏆", title: "nav.finale", desc: "hub.finale.desc", tag: "hub.finale.tag", hue: "46" },
  { key: "karijera", href: "/karijera", ic: "🧭", title: "career.share", desc: "hub.career.desc", tag: "hub.career.tag", hue: "200" },
  { key: "igrac", href: "/igrac", ic: "🕵️", title: "player.share", desc: "hub.player.desc", tag: "hub.player.tag", hue: "140" },
  { key: "bingo", href: "/bingo", ic: "🎯", title: "bingo.share", desc: "hub.bingo.desc", tag: "hub.bingo.tag", hue: "8" },
  { key: "kviz", href: "/kviz", ic: "🧠", title: "hub.kviz.t", desc: "hub.kviz.desc", tag: "hub.kviz.tag", hue: "280" },
];
const SOON: { ic: string; t: Key; d: Key }[] = [
  { ic: "📈", t: "hub.soon1.t", d: "hub.soon1.d" },
  { ic: "🏟️", t: "hub.soon2.t", d: "hub.soon2.d" },
  { ic: "🔁", t: "hub.soon3.t", d: "hub.soon3.d" },
  { ic: "🌍", t: "hub.soon4.t", d: "hub.soon4.d" },
];

function untilMidnight() {
  const z = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Zagreb" }));
  const n = new Date(z); n.setHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((n.getTime() - z.getTime()) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function Home() {
  const t = useT();
  const [hub, setHub] = useState<Hub | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState("");
  const [clock, setClock] = useState("");
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    const a = new URLSearchParams(window.location.search).get("auth");
    if (a) {
      const m: Record<string, Key> = { ok: "auth.ok", cancelled: "auth.cancelled", unverified: "auth.unverified", unavailable: "auth.unavailable", failed: "auth.failed" };
      setNotice(m[a] ?? "");
      window.history.replaceState(null, "", window.location.pathname);
    }
    const ch = readCache<Hub>("hub"), cm = readCache<Me>("me");
    if (ch) setHub(ch);
    if (cm) setMe(cm);
    fetch("/api/hub", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!j.error) { setHub(j); writeCache("hub", j); } }).catch(() => {});
    fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then((j: Me) => {
      setMe(j); writeCache("me", j);
      let seen = false;
      try { seen = !!localStorage.getItem(WELCOME_KEY); } catch { /* privatni način */ }
      if (!j.signedIn && j.googleEnabled && !seen) setAsk(true);
    }).catch(() => {});
    setClock(untilMidnight());
    const t = setInterval(() => setClock(untilMidnight()), 1000);
    return () => clearInterval(t);
  }, []);

  const asGuest = () => { try { localStorage.setItem(WELCOME_KEY, "1"); } catch { /* ignore */ } setAsk(false); };
  useEffect(() => {
    if (!ask) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") asGuest(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [ask]);

  const done = hub?.doneCount ?? 0;
  
  return (
    <main>
      {ask && (
        <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="wl-t">
          <div className="welcome-box">
            <h2 id="wl-t">{t("welcome.title")}</h2>
            <p className="mut">{t("welcome.sub")}</p>
            <GoogleButton big />
            <button type="button" className="alt" onClick={asGuest}>{t("welcome.guest")}</button>
            <p className="mut" style={{ fontSize: 13, margin: "8px 0 0" }}>{t("welcome.note")}</p>
          </div>
        </div>
      )}
      <InstallApp />
      <GuestNudge signedIn={!!me?.signedIn} googleEnabled={!!me?.googleEnabled} done={done} />
      <section className="hero">
        <div>
          <p className="eyebrow">{t("hub.eyebrow")}</p>
          <h1>{t("hub.title1")} <span>{t("hub.title2", { n: GAMES.length })}</span></h1>
          <p className="sub">{t("hub.sub")}</p>
        </div>
        <div className="led" role="group" aria-label={`${t("hub.scoreboard")} ${done}/${GAMES.length}`}>
          <div className="lt">{t("hub.scoreboard")}</div>
          <div className="ls"><b>{done}</b><i>:</i><b>{GAMES.length}</b></div>
          <div className="lb">{t("hub.next")} <b>{clock || "--:--:--"}</b></div>
        </div>
      </section>

      {notice && <div className="last" role="status">{notice}</div>}

      <Link className="card" href="/arhiva" style={{ display: "block", textDecoration: "none", color: "inherit", margin: "0 0 16px" }}><b>📚 {t("arch.linkTitle")}</b><br /><span className="mut">{t("arch.linkSub")}</span></Link>
      <div className="games">
        {GAMES.map((g, i) => {
          const s = hub?.[g.key];
          return (
            <Link key={g.key} href={g.href} className={"gcard" + (s?.state === "done" ? " done" : "")} style={{ ["--h" as string]: g.hue, animationDelay: `${i * 60}ms` }}>
              <span className="gno" aria-hidden>{i + 1}</span>
              <span className="gic">{g.ic}</span>
              <span className="gt">{t(g.title)}</span>
              <span className="gd">{t(g.desc)}</span>
              <span className="gf">
                <span className="tag">{t(g.tag)}</span>
                <span className={"st " + (s?.state ?? "new")}>{s?.state === "done" ? "✓ " : s?.state === "playing" ? "● " : ""}{s?.k ? t(s.k as Key, s.v) : "…"}</span>
              </span>
              <span className="go">{t(s?.state === "done" ? "hub.view" : s?.state === "playing" ? "hub.continue" : "hub.play")} →</span>
            </Link>
          );
        })}
      </div>

      <a className="card" href="/lige" style={{ display: "block", textDecoration: "none", color: "inherit", margin: "16px 0" }}><b>👥 {t("lg.link")}</b><br /><span className="mut">{t("lg.linkSub")}</span></a>

      <h2 className="sec">{t("hub.soon")}</h2>
      <div className="soon">
        {SOON.map((s) => (
          <div key={s.t} className="scard"><span className="gic">{s.ic}</span><b>{t(s.t)}</b><span className="mut">{t(s.d)}</span><i>{t("hub.soonTag")}</i></div>
        ))}
      </div>

      <Link href="/profil" className="card prof-link" style={{ marginTop: 22 }}>
        <span className="avatar" style={{ width: 52, height: 52, fontSize: 28, borderRadius: 16 }} aria-hidden>{me?.avatar ?? "👤"}</span>
        <span style={{ flex: 1 }}><b>{me?.name ?? t("hub.profile")}</b><br /><span className="mut">{t("hub.profileSub")}</span></span>
        <span aria-hidden style={{ color: "var(--b)", fontWeight: 800 }}>→</span>
      </Link>
      <p className="mut fine"><Link href="/privatnost">{t("c.privacy")}</Link></p>
    </main>
  );
}
