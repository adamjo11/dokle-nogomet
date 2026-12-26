"use client";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";

function b64(s: string) {
  const p = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export default function PushToggle() {
  const t = useT();
  const [st, setSt] = useState<"load" | "off" | "on" | "denied" | "nosupport" | "ios">("load");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      const ua = navigator.userAgent;
      const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setSt(ios && !standalone ? "ios" : "nosupport");
      if (Notification.permission === "denied") return setSt("denied");
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const sub = await (await navigator.serviceWorker.ready.catch(() => reg)).pushManager.getSubscription();
        setSt(sub && Notification.permission === "granted" ? "on" : "off");
      } catch { setSt("nosupport"); }
    })();
  }, []);

  async function enable() {
    setBusy(true); setErr("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setSt(perm === "denied" ? "denied" : "off"); return; }
      const { publicKey } = await fetch("/api/push/key").then((r) => r.json());
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) });
      const r = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!r.ok) throw new Error();
      setSt("on");
    } catch { setErr(t("c.failed")); }
    finally { setBusy(false); }
  }
  async function disable() {
    setBusy(true); setErr("");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/unsubscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setSt("off");
    } catch { setErr(t("c.failed")); }
    finally { setBusy(false); }
  }

  if (st === "load") return null;
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h2>🔔 {t("push.title")}</h2>
      <p className="mut" style={{ marginTop: 0 }}>{t("push.sub")}</p>
      {st === "off" && <button disabled={busy} onClick={enable}>{t("push.enable")}</button>}
      {st === "on" && <><p style={{ margin: "0 0 10px" }}>✓ {t("push.on")}</p><button className="alt" disabled={busy} onClick={disable}>{t("push.disable")}</button></>}
      {st === "denied" && <p className="err" style={{ margin: 0 }}>{t("push.denied")}</p>}
      {st === "ios" && <p style={{ margin: 0 }}>{t("push.ios")}</p>}
      {st === "nosupport" && <p className="mut" style={{ margin: 0 }}>{t("push.nosupport")}</p>}
      {err && <p className="err" role="status">{err}</p>}
    </div>
  );
}
