"use client";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { useArchive } from "@/lib/archiveClient";

export default function ArchiveBanner() {
  const t = useT();
  const d = useArchive();
  if (!d) return null;
  const [y, m, day] = d.split("-");
  return (
    <div className="last" role="status" style={{ marginBottom: 12 }}>
      📚 {t("arch.banner", { d: `${Number(day)}.${Number(m)}.${y}.` })} <Link href="/arhiva" style={{ marginLeft: 8, whiteSpace: "nowrap" }}>{t("arch.back")}</Link>
    </div>
  );
}
