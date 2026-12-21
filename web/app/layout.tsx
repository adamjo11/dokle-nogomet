import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Do finala – dnevna nogometna kviz igra",
  description: "8 nogometnih pitanja dnevno, po jedan odgovor. Što je odgovor rjeđi, to dalje stižeš do Lige prvaka.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hr">
      <body>{children}</body>
    </html>
  );
}
