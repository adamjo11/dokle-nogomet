// Zasebna instalacijska aplikacija samo za admin (početni zaslon vlasnika).
export const dynamic = "force-static";
export function GET() {
  const m = {
    id: "/admin",
    name: "Do finala – Admin",
    short_name: "DF Admin",
    description: "Administracija igre Do finala.",
    start_url: "/admin?utm_source=pwa",
    scope: "/admin",
    display: "standalone",
    orientation: "portrait",
    background_color: "#03140d",
    theme_color: "#03140d",
    lang: "hr",
    icons: [
      { src: "/admin-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/admin-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/admin-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(m), { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } });
}
