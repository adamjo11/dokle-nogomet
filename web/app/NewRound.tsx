"use client";
import { useState } from "react";
import { useT } from "@/lib/i18n";

// Neograničene probne runde: nova igra s drugim igračem/pitanjima (ne ulazi u ljestvice ni serije).
export default function NewRound({ round, onNew }: { round?: number; onNew: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const t = useT();
  return (
    <div className="newround">
      {!!round && <span className="pill">🧪 {t("c.practice", { n: round })}</span>}
      <button className="small alt" disabled={busy} onClick={async () => { setBusy(true); try { await onNew(); } finally { setBusy(false); } }}>
        {busy ? t("c.loadingBtn") : `🔁 ${t("c.newRound")}`}
      </button>
    </div>
  );
}
