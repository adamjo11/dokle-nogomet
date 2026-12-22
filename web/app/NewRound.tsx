"use client";
import { useState } from "react";

// Neograničene probne runde: nova igra s drugim igračem/pitanjima (ne ulazi u ljestvice ni serije).
export default function NewRound({ round, onNew }: { round?: number; onNew: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="newround">
      {!!round && <span className="pill">🧪 Probna runda #{round}</span>}
      <button className="small alt" disabled={busy} onClick={async () => { setBusy(true); try { await onNew(); } finally { setBusy(false); } }}>
        {busy ? "Učitavam…" : "🔁 Nova runda"}
      </button>
    </div>
  );
}
