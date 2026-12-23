"use client";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";

type Item = { id: string; text: string; category: string; status: "pending" | "approved" | "rejected"; reason: string | null; merged_to: string | null; km: number | null; unseen: boolean };

// Pri ulasku na stranicu: obavijest o odlukama za igračeve prijave odgovora (prihvaćeno / odbijeno + objašnjenje).
export default function ReportNotices() {
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    fetch("/api/reports", { cache: "no-store" }).then((r) => r.json()).then((j) => setItems((j.items ?? []).filter((i: Item) => i.unseen))).catch(() => {});
  }, []);
  if (items.length === 0) return null;
  const close = () => { setItems([]); void fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seen: true }) }); };
  return (
    <div className="notice" role="status" aria-live="polite">
      <b>🔔 {t("rep.noticeTitle")}</b>
      <ul>
        {items.map((i) => (
          <li key={i.id}>
            {i.status === "approved"
              ? <>✅ {t(i.km ? "rep.approvedPts" : "rep.approvedMsg", { a: i.text, c: i.category, km: i.km ?? 0 })}{i.merged_to ? ` ${t("rep.mergedTo", { a: i.merged_to })}` : ""}</>
              : <>❌ {t("rep.rejectedMsg", { a: i.text, c: i.category })}{i.reason ? <><br /><span className="mut">{t("rep.reason")}: {i.reason}</span></> : null}</>}
          </li>
        ))}
      </ul>
      <button type="button" className="small" onClick={close}>{t("rep.ok")}</button>
    </div>
  );
}
