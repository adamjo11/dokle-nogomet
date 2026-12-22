import type { Metadata, Viewport } from "next";
import "./globals.css";
import Nav from "./Nav";
import Backdrop from "./Backdrop";
import ReportNotices from "./ReportNotices";
import { I18nProvider } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Do finala – dnevna nogometna kviz igra",
  description: "8 nogometnih pitanja dnevno, po jedan odgovor. Što je odgovor rjeđi, to dalje stižeš do Lige prvaka.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#03140d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hr">
      <body>
        <div className="pitch" aria-hidden>
          <svg viewBox="0 0 1000 640" preserveAspectRatio="xMidYMid slice">
            <rect x="30" y="30" width="940" height="580" rx="4" />
            <line x1="500" y1="30" x2="500" y2="610" />
            <circle cx="500" cy="320" r="92" /><circle cx="500" cy="320" r="4" className="sp" />
            <rect x="30" y="170" width="150" height="300" /><rect x="30" y="245" width="52" height="150" />
            <rect x="820" y="170" width="150" height="300" /><rect x="918" y="245" width="52" height="150" />
            <path d="M180 270 A62 62 0 0 1 180 370" /><path d="M820 270 A62 62 0 0 0 820 370" />
          </svg>
        </div>
        <Backdrop />
        <I18nProvider><Nav /><ReportNotices />{children}</I18nProvider>
      </body>
    </html>
  );
}
