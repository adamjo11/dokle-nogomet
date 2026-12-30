import type { Metadata } from "next";
import AdminSW from "./AdminSW";
export const metadata: Metadata = {
  title: "Admin – Do finala",
  robots: { index: false, follow: false },
  manifest: "/admin.webmanifest",
  icons: { icon: "/admin-192.png", apple: "/admin-apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "DF Admin", statusBarStyle: "black-translucent" },
};
export default function AdminLayout({ children }: { children: React.ReactNode }) { return <><AdminSW />{children}</>; }
