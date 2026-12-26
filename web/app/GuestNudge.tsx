"use client";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import GoogleButton from "./GoogleButton";

const KEY = "dn_nudge_until";

// Nakon prve odigrane igre gostu nudimo prijavu da ne izgubi niz i rezultate (skrivljivo na 3 dana).
export default function GuestNudge({ signedIn, googleEnabled, done }: { signedIn: boolean; googleEnabled: boolean; done: number }) {
  const t = useT();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    let until = 0;
    try { until = Number(localStorage.getItem(KEY) ?? 0); } catch { /* privatni način */ }
    setHidden(Date.now() < until);
  }, []);
  if (signedIn || !googleEnabled || done < 1 || hidden) return null;
  const later = () => { try { localStorage.setItem(KEY, String(Date.now() + 3 * 864e5)); } catch { /* ignore */ } setHidden(true); };
  return (
    <div className="card" style={{ margin: "0 0 14px", padding: 14 }} role="region" aria-label={t("nudge.title")}>
      <b>💾 {t("nudge.title")}</b>
      <p className="mut" style={{ margin: "6px 0 10px", fontSize: 14 }}>{t("nudge.sub")}</p>
      <GoogleButton big />
      <button type="button" className="linklike" style={{ marginTop: 10 }} onClick={later}>{t("nudge.later")}</button>
    </div>
  );
}
