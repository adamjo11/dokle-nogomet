"use client";
// Sintetizirani zvukovi (WebAudio), bez datoteka. Pokreću se tek nakon korisnikove radnje (preglednik zahtijeva).
let ctx: AudioContext | null = null;
export const soundOn = () => { try { return localStorage.getItem("sound") !== "off"; } catch { return true; } };
export const setSound = (on: boolean) => { try { localStorage.setItem("sound", on ? "on" : "off"); } catch {} };

function ac(): AudioContext | null {
  if (!soundOn()) return null;
  try {
    if (!ctx) { const A = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!A) return null; ctx = new A(); }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch { return null; }
}
function tone(c: AudioContext, f: number, at: number, dur: number, type: OscillatorType = "sine", vol = 0.18, to?: number) {
  const t0 = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.03);
}
function noise(c: AudioContext, at: number, dur: number, vol: number, freq: number, swell = false) {
  const t0 = c.currentTime + at, n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(); s.buffer = b;
  const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 0.8;
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + (swell ? dur * 0.45 : 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f).connect(g).connect(c.destination); s.start(t0);
}
function whistle(c: AudioContext, at: number, dur: number) {
  const t0 = c.currentTime + at, o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain();
  o.type = "sine"; o.frequency.value = 2800; l.frequency.value = 34; lg.gain.value = 170;
  l.connect(lg).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.13, t0 + 0.02); g.gain.setValueAtTime(0.13, t0 + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination); o.start(t0); l.start(t0); o.stop(t0 + dur + 0.02); l.stop(t0 + dur + 0.02);
}
const horn = (c: AudioContext, at: number) => { tone(c, 392, at, 0.35, "sawtooth", 0.09, 523); tone(c, 523, at + 0.3, 0.3, "sawtooth", 0.09); };

// Pljesak: puno kratkih, nasumičnih "udaraca" šuma visoke frekvencije
function applause(c: AudioContext, at: number, dur: number, vol: number) {
  const n = Math.floor(dur * 55);
  for (let i = 0; i < n; i++) {
    const env = Math.sin((Math.PI * i) / n); // narasta pa utihne
    noise(c, at + Math.random() * dur, 0.03 + Math.random() * 0.04, vol * (0.3 + 0.7 * env) * Math.random(), 2200 + Math.random() * 2600);
  }
  noise(c, at, dur, vol * 0.5, 1800, true);
}
// Huk publike: niski, dugi val šuma uz "uuu" glasove
function roar(c: AudioContext, at: number, dur: number, vol: number) {
  noise(c, at, dur, vol, 450, true); noise(c, at, dur, vol * 0.7, 900, true); noise(c, at + 0.2, dur - 0.2, vol * 0.4, 1600, true);
  [165, 196, 247].forEach((f, i) => tone(c, f, at + 0.05 * i, dur * 0.8, "sawtooth", 0.025, f * 1.12));
}
// Navijački "ooo" kod velike šanse
function ooh(c: AudioContext, at: number) { noise(c, at, 0.7, 0.14, 600, true); tone(c, 330, at, 0.6, "triangle", 0.05, 440); }

// Zvuk jednog koraka (po vrsti odgovora)
export function stepSound(kind: string) {
  const c = ac(); if (!c) return;
  switch (kind) {
    case "centrsut": tone(c, 190, 0, 0.14, "triangle", 0.25, 90); noise(c, 0, 0.06, 0.08, 400); break;
    case "pas": tone(c, 520, 0, 0.16, "sine", 0.2); noise(c, 0, 0.04, 0.05, 1200); break;
    case "progresivan": tone(c, 520, 0, 0.12); tone(c, 700, 0.1, 0.18); break;
    case "sansa": [523, 659, 784].forEach((f, i) => tone(c, f, i * 0.09, 0.18, "triangle", 0.2)); ooh(c, 0.25); break;
    case "asistencija": [523, 659, 784, 1046].forEach((f, i) => tone(c, f, i * 0.08, 0.2, "triangle", 0.2)); tone(c, 2093, 0.34, 0.25, "sine", 0.08); applause(c, 0.3, 1.4, 0.1); break;
    case "gol": horn(c, 0); noise(c, 0, 0.9, 0.18, 900, true); applause(c, 0.35, 2.6, 0.16); break;
    case "hattrick": [0, 0.5, 1].forEach((a) => horn(c, a)); roar(c, 0, 4.2, 0.4); applause(c, 1.2, 3.4, 0.14); tone(c, 1046, 1.5, 0.5, "triangle", 0.12); break;
    default: tone(c, 240, 0, 0.4, "sawtooth", 0.1, 110); noise(c, 0.1, 0.8, 0.07, 500, true); break; // 0 bodova
  }
}
// Fanfara za novu dosegnutu razinu (1..5; 5 = finale)
export function levelSound(level: number) {
  const c = ac(); if (!c) return;
  const at = 0.15;
  whistle(c, at, 0.28); whistle(c, at + 0.38, 0.5);
  const base = 392 * Math.pow(2, Math.min(level, 5) / 12);
  [1, 1.26, 1.5, 2].slice(0, level >= 5 ? 4 : 3).forEach((m, i) => tone(c, base * m, at + 0.95 + i * 0.13, 0.35, "square", 0.07));
  noise(c, at + 0.9, level >= 5 ? 2.4 : 1.1, level >= 5 ? 0.3 : 0.16, 1000, true);
  if (level >= 5) [523, 659, 784, 1046, 1318].forEach((f, i) => tone(c, f, at + 1.3 + i * 0.12, 0.6, "triangle", 0.12));
}

// Svečana pobjednička fanfara (vlastita skladba, ne prava himna Lige prvaka): osvojen cilj = pobjeda u Ligi prvaka
export function championsSound() {
  const c = ac(); if (!c) return;
  const chord = (at: number, dur: number, notes: number[], vol = 0.05) => notes.forEach((f) => { tone(c, f, at, dur, "sawtooth", vol); tone(c, f / 2, at, dur, "triangle", vol); });
  const D = 293.66, F = 369.99, A = 440, B = 493.88, Cs = 554.37, E = 659.25, Fs = 739.99, A5 = 880;
  [0, 0.25, 0.5].forEach((a) => tone(c, 80, a, 0.4, "sine", 0.4, 40)); // timpani
  whistle(c, 0.1, 0.6);
  chord(0.9, 1.0, [D, A, D * 2]);
  chord(1.9, 1.0, [B / 2 * 2, F, B]);
  chord(2.9, 1.0, [A / 1, Cs, E]);
  chord(3.9, 1.6, [D, Fs, A, D * 2], 0.06);
  // melodija trube
  [[A, 0.9], [D * 2, 1.2], [E, 1.9], [Fs, 2.9], [A5, 3.9]].forEach(([f, a]) => tone(c, f, a, a === 3.9 ? 1.8 : 0.9, "square", 0.05));
  noise(c, 3.9, 4, 0.3, 700, true); roar(c, 3.9, 5, 0.35); applause(c, 4.4, 6, 0.16);
  [1046, 1318, 1568, 2093].forEach((f, i) => tone(c, f, 4.2 + i * 0.15, 0.9, "triangle", 0.08));
}
