// Animirana nogometna pozadina: reflektori, publika s bljeskalicama i napadač koji svako malo zabije gol.
// Sve je izvorni SVG/CSS (bez fotografija stvarnih osoba), tiho i iza sadržaja.
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export default function Backdrop() {
  const heads = Array.from({ length: 96 }, (_, i) => ({ x: 8 + i * 16.8 + rnd(i) * 6, y: 470 + rnd(i + 7) * 22, r: 7 + rnd(i + 3) * 4 }));
  const flashes = Array.from({ length: 22 }, (_, i) => ({ x: 30 + rnd(i + 40) * 1540, y: 455 + rnd(i + 90) * 30, d: rnd(i + 5) * 6, p: 2.4 + rnd(i + 9) * 3 }));
  return (
    <div className="scene" aria-hidden>
      <div className="beam b1" /><div className="beam b2" />
      <svg viewBox="0 0 1600 520" preserveAspectRatio="xMidYMax slice">
        <defs>
          <pattern id="net" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M0 0L14 14M14 0L0 14" /></pattern>
        </defs>
        {/* gol */}
        <g className="goal">
          <rect x="1340" y="292" width="200" height="150" fill="url(#net)" className="netfill" />
          <path d="M1340 442V292H1540V442" className="post" />
        </g>
        {/* napadač */}
        <g className="striker">
          <circle cx="250" cy="330" r="15" className="body" />
          <path d="M250 348V396" className="limb" />
          <path d="M250 358L226 384M250 358L274 376" className="limb" />
          <path d="M250 396L240 442" className="limb" />
          <path d="M250 396L262 442" className="limb kick" />
        </g>
        <line x1="0" y1="442" x2="1600" y2="442" className="ground" />
        {/* lopta */}
        <g>
          <circle r="11" className="ball">
            <animateMotion dur="9s" repeatCount="indefinite" calcMode="linear" keyPoints="0;0;1;1" keyTimes="0;0.21;0.4;1" path="M296 430 Q800 40 1430 380" />
            <animate attributeName="opacity" dur="9s" repeatCount="indefinite" values="1;1;1;0;0;1" keyTimes="0;0.4;0.8;0.9;0.99;1" />
          </circle>
        </g>
        {/* slavlje */}
        <g className="burst">{[0, 1, 2, 3, 4, 5, 6].map((i) => <circle key={i} cx="1440" cy="360" r="5" className={"cf c" + i} />)}</g>
        {/* publika */}
        <g className="crowd">{heads.map((h, i) => <circle key={i} cx={h.x} cy={h.y} r={h.r} />)}<rect x="0" y="494" width="1600" height="40" /></g>
        {flashes.map((f, i) => <circle key={i} cx={f.x} cy={f.y} r="2.6" className="flash" style={{ animationDelay: `${f.d}s`, animationDuration: `${f.p}s` }} />)}
      </svg>
    </div>
  );
}
