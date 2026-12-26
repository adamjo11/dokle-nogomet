import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Do finala – dnevna nogometna igraonica",
    short_name: "Do finala",
    description: "Pet dnevnih nogometnih igara: Do finala, Pogodi karijeru, Pogodi igrača, Box2Box i kviz.",
    start_url: "/?utm_source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#03140d",
    theme_color: "#03140d",
    lang: "hr",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
