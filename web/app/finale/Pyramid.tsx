"use client";
import { useT } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/hr";

export const STATIONS: Key[] = ["fin.s1", "fin.s2", "fin.s3", "fin.s4", "fin.s5", "fin.s6", "fin.s7"];
const TH = [0, 0.12, 0.3, 0.5, 0.7, 1150 / 1300, 1]; // finale = 1150 od 1300, pobjeda = vrh // udio cilja za ulazak u razinu

export function levelOf(km: number, goal: number) {
  const r = km / goal;
  let l = 0;
  TH.forEach((x, i) => { if (r >= x) l = i; });
  return l;
}

// Piramida nogometnih liga: od amatera (dno) do finala Lige prvaka (vrh).
export default function Pyramid({ km, goal }: { km: number; goal: number }) {
  const t = useT();
  const cur = levelOf(km, goal);
  const H = 44, G = 4, top = 30, cx = 200;
  const hw = (y: number) => 3 + ((y - top) / (7 * (H + G))) * 183; // vrh je šiljak
  const next = cur < 6 ? TH[cur + 1] : 1, prev = TH[cur];
  const frac = cur >= 6 ? 1 : Math.max(0, Math.min(1, (km / goal - prev) / (next - prev)));
  const by = top + (6 - cur) * (H + G) + H / 2;
  const bx = cur >= 6 ? cx : cx + (frac - 0.5) * hw(by) * 1.3;
  return (
    <svg viewBox="0 0 400 372" width="100%" className="pyr" role="img" aria-label={t(STATIONS[cur])}>
      {STATIONS.map((k, i) => {
        const j = 6 - i; // 0 = vrh
        const y1 = top + j * (H + G), y2 = y1 + H;
        const pts = `${cx - hw(y1)},${y1} ${cx + hw(y1)},${y1} ${cx + hw(y2)},${y2} ${cx - hw(y2)},${y2}`;
        const cls = i < cur ? "done" : i === cur ? "cur" : "";
        return (
          <g key={k} className={"lv " + cls}>
            <polygon points={pts} />
            {i === 6
              ? <><text x={cx} y={y2 - 9} textAnchor="middle" style={{ fontSize: 22 }}>🏆</text><text x={cx} y={top - 8} textAnchor="middle" style={{ fontSize: 15 }}>{t(k)}</text></>
              : <text x={cx} y={(y1 + y2) / 2 + 5} textAnchor="middle">{t(k)}</text>}
          </g>
        );
      })}
      <g className="pball" style={{ transform: `translate(${bx}px,${by}px)` }}>
        <circle r="13" className="pb" /><text y="6" textAnchor="middle" fontSize="16">⚽</text>
      </g>
    </svg>
  );
}
