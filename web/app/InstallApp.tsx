"use client";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export default function InstallApp() {
  const t = useT();
  const [ev, setEv] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(true);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    const ua = navigator.userAgent;
    setIos(/iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1));
    const onBip = (e: Event) => { e.preventDefault(); setEv(e as BIPEvent); };
    const onDone = () => { setInstalled(true); setEv(null); };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onDone);
    return () => { window.removeEventListener("beforeinstallprompt", onBip); window.removeEventListener("appinstalled", onDone); };
  }, []);

  if (installed || (!ev && !ios)) return null;

  async function click() {
    if (ev) { await ev.prompt(); await ev.userChoice.catch(() => null); setEv(null); }
    else setHelp((h) => !h);
  }

  return (
    <div className="card" style={{ margin: "0 0 14px", padding: 12 }}>
      <button type="button" onClick={click} style={{ width: "100%" }}>📲 {t("pwa.install")}</button>
      <p className="mut" style={{ margin: "6px 0 0", fontSize: 13, textAlign: "center" }}>{t("pwa.sub")}</p>
      {help && <p style={{ margin: "10px 0 0" }}><b>{t("pwa.iosTitle")}</b><br />{t("pwa.iosSteps")}</p>}
    </div>
  );
}
