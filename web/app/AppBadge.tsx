"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Na ikoni instalirane aplikacije prikazuje broj današnjih igara koje još nisu odigrane.
const TOTAL = 5;
export default function AppBadge() {
  const path = usePathname();
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!nav.setAppBadge) return;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (!standalone) return;
    let off = false;
    fetch("/api/hub", { cache: "no-store" }).then((r) => r.json()).then((h: { doneCount?: number; error?: string }) => {
      if (off || h.error || typeof h.doneCount !== "number") return;
      const left = Math.max(0, TOTAL - h.doneCount);
      (left > 0 ? nav.setAppBadge!(left) : nav.clearAppBadge?.())?.catch(() => {});
    }).catch(() => {});
    return () => { off = true; };
  }, [path]);
  return null;
}
