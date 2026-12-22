import { ImageResponse } from "next/og";

export const alt = "Do finala – dnevna nogometna igraonica";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  const line = "rgba(255,255,255,0.18)";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "linear-gradient(135deg,#03140d,#0a3a22)", color: "#fff", alignItems: "center", justifyContent: "center" }}>
        <div style={{ position: "absolute", left: 40, top: 40, right: 40, bottom: 40, border: `4px solid ${line}`, display: "flex" }} />
        <div style={{ position: "absolute", left: 600 - 2, top: 40, width: 4, height: 550, background: line, display: "flex" }} />
        <div style={{ position: "absolute", left: 600 - 110, top: 315 - 110, width: 220, height: 220, borderRadius: 110, border: `4px solid ${line}`, display: "flex" }} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ fontSize: 40, color: "#f5c542", letterSpacing: 6, display: "flex" }}>DNEVNA NOGOMETNA IGRAONICA</div>
          <div style={{ fontSize: 150, fontWeight: 800, marginTop: 10, display: "flex" }}>Do finala</div>
          <div style={{ fontSize: 38, marginTop: 14, color: "#cfe9d9", display: "flex" }}>Karijera · Igrač · Box2Box · Kviz</div>
          <div style={{ fontSize: 34, marginTop: 28, background: "#f5c542", color: "#03140d", padding: "10px 34px", borderRadius: 50, display: "flex" }}>Možeš li do finala?</div>
        </div>
      </div>
    ),
    size,
  );
}
