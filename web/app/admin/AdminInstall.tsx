"use client";
import { useEffect, useState } from "react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// Gumb za instalaciju zasebne admin aplikacije (ikona s oznakom ADMIN).
export default function AdminInstall() {
  const [ev, setEv] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [help, setHelp] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
    const ua = navigator.userAgent;
    setIos(/iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1));
    const onBip = (e: Event) => { e.preventDefault(); setEv(e as BIPEvent); };
    const onDone = () => { setDone(true); setEv(null); };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onDone);
    return () => { window.removeEventListener("beforeinstallprompt", onBip); window.removeEventListener("appinstalled", onDone); };
  }, []);

  if (standalone) return null;
  if (done) return <p className="sub">✅ Admin aplikacija je instalirana.</p>;

  async function click() {
    if (ev) { await ev.prompt(); await ev.userChoice.catch(() => null); setEv(null); }
    else setHelp((h) => !h);
  }

  return (
    <div className="card" style={{ margin: "0 0 14px", padding: 12 }}>
      <button type="button" className="small" onClick={click}>📲 Instaliraj admin aplikaciju</button>
      {help && (
        <p style={{ margin: "10px 0 0", fontSize: 14 }}>
          {ios
            ? "Na iPhoneu: gumb za dijeljenje pa „Dodaj na početni zaslon“ (u Safariju, ne u aplikaciji Do finala)."
            : "Otvori izbornik preglednika (⋮) pa „Instaliraj aplikaciju“. Ako se ova stranica otvorila unutar aplikacije Do finala, prvo odaberi ⋮ → „Otvori u Chromeu“."}
        </p>
      )}
    </div>
  );
}
