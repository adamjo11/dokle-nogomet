import type { Metadata, Viewport } from "next";
import "./globals.css";
import Nav from "./Nav";
import Backdrop from "./Backdrop";
import ReportNotices from "./ReportNotices";
import AppBadge from "./AppBadge";
import { I18nProvider } from "@/lib/i18n";

const SITE = (process.env.APP_URL?.trim() || "https://dokle-nogomet.vercel.app").replace(/\/+$/, "");
const TITLE = "Do finala – dnevna nogometna igraonica";
const DESC = "Pet dnevnih nogometnih igara: Do finala, Pogodi karijeru, Pogodi igrača, Box2Box i kviz. Što je odgovor rjeđi, to dalje stižeš.";
export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: TITLE,
  description: DESC,
  openGraph: { title: TITLE, description: DESC, url: SITE, siteName: "Do finala", type: "website", locale: "hr_HR" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESC },
  icons: { icon: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }, { url: "/icon-512.png", sizes: "512x512", type: "image/png" }], apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Do finala", statusBarStyle: "black-translucent" },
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
        <I18nProvider><Nav /><AppBadge /><ReportNotices />{children}</I18nProvider>
      </body>
    </html>
  );
}
