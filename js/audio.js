// All sound and music, made with Web Audio. No files.
// Every sound, drum and note is computed once into an AudioBuffer; playing is one source + one gain.
// Game (volumes, pause) is only touched inside functions: the import is a circle.
import { Game } from './core/game.js'
import { looksRandom } from './core/sim.js' // never the fight's random numbers: devices without sound would drift apart

// ---- synth ----
// A layer: w wave, f -> to (Hz sweep), at (start s), d (length s), v volume, a attack s, k decay (0 = flat),
// lp/hp/bp filter Hz (lpTo/bpTo sweep), q, dr drive, vib [Hz, depth], am [Hz, depth]
const T = (w, f, to, d, v, o) => ({ w, f, to, d, v, ...o })
const N = (d, v, o) => ({ w: 'noise', f: 0, to: 0, d, v, ...o })

function layer(out, sr, s) {
  const { w, f, to = f, d, v, at = 0, a = 0.002, k = 5, q = 0.8, dr = 0, vib, am } = s
  const start = Math.round(at * sr), n = Math.min(Math.round(d * sr), out.length - start)
  const kind = s.bp ? 1 : s.lp ? 0 : -1, cut = s.bp || s.lp, cutTo = s.bpTo || s.lpTo || cut
  const rel = Math.min(n, sr * 0.012), hpk = s.hp ? Math.exp(-6.2832 * s.hp / sr) : 0
  let ph = 0, step = 0, a1 = 0, a2 = 0, a3 = 0, c1 = 0, c2 = 0, hx = 0, hy = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr, u = i / n
    if (i % 32 === 0) {
      step = f ? f * Math.pow(to / f, u) / sr : 0
      if (vib) step *= 1 + vib[1] * Math.sin(6.2832 * vib[0] * t)
      if (kind >= 0) {
        const g = Math.tan(Math.PI * Math.min(cut * Math.pow(cutTo / cut, u), sr * 0.45) / sr)
        a1 = 1 / (1 + g * (g + 1 / q)); a2 = g * a1; a3 = g * a2
      }
    }
    ph += step
    if (ph >= 1) ph -= 1
    let x = w === 'noise' ? looksRandom() * 2 - 1
      : w === 'sine' ? Math.sin(6.2832 * ph)
      : w === 'saw' ? 2 * ph - 1
      : w === 'square' ? (ph < 0.5 ? 0.8 : -0.8)
      : 4 * Math.abs(ph - 0.5) - 1
    if (dr) x = Math.tanh(x * dr)
    if (kind >= 0) {
      const v3 = x - c2, v1 = a1 * c1 + a2 * v3, v2 = c2 + a2 * c1 + a3 * v3
      c1 = 2 * v1 - c1; c2 = 2 * v2 - c2
      x = kind ? v1 / q : v2
    }
    if (hpk) { hy = hpk * (hy + x - hx); hx = x; x = hy }
    let e = t < a ? t / a : k ? Math.exp(-k * (t - a) / (d - a)) : 1
    if (n - i < rel) e *= (n - i) / rel
    if (am) e *= 1 - am[1] * (0.5 + 0.5 * Math.sin(6.2832 * am[0] * t))
    out[start + i] += x * e * v
  }
}

/** Renders [seconds, peak, layers, drive]; yields between layers so that no slice is long. */
function* render([sec, level, layers, drive = 1.3], sr) {
  const out = new Float32Array(Math.ceil(sec * sr))
  for (const l of layers) { layer(out, sr, l); yield }
  let max = 1e-9
  for (let i = 0; i < out.length; i++) max = Math.max(max, Math.abs(out[i]))
  const top = Math.tanh(drive), fade = Math.min(out.length, sr * 0.006)
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] / max * drive) / top * level * Math.min(1, (out.length - i) / fade)
  return out
}

// ---- sounds ----
const hz = m => 440 * Math.pow(2, (m - 69) / 12)
const click = (v = 0.6, at = 0) => N(0.012, v, { at, hp: 2500, a: 0.0005, k: 3 })
const thump = (f, to, d, v = 1, at = 0) => T('sine', f, to, d, v, { at, a: 0.001, k: 4 })
const ring = (f, d, v, at = 0, o) => T('sine', f, f, d, v, { at, k: 5, ...o })
const arp = (w, notes, gap, d, v, o) => notes.map((m, i) => T(w, hz(m), hz(m), d, v, { at: i * gap, k: 4, lp: 5000, ...o }))
const metal = (f, d, v, at = 0) => [1, 1.51, 2.23, 3.11].map((r, i) => ring(f * r, d / (1 + i * 0.4), v / (1 + i * 0.5), at))
const crackle = (d, v, lp, at = 0) => N(d, v, { at, lp, am: [37, 1], k: 3 })
const roar = (d, f, v) => [
  T('saw', f, f * 0.6, d, v, { a: 0.08, k: 2, bp: 520, bpTo: 330, q: 2.5, dr: 3, vib: [23, 0.08] }),
  T('saw', f * 1.51, f * 0.85, d, v * 0.8, { a: 0.1, k: 2, bp: 1100, bpTo: 700, q: 3, vib: [29, 0.1] }),
  T('square', f * 0.5, f * 0.35, d, v * 0.6, { a: 0.05, k: 2, lp: 300, am: [31, 0.6] }),
  N(d, v * 0.7, { a: 0.1, k: 2.5, bp: 900, bpTo: 400, q: 1.5, am: [27, 0.8] }),
  thump(f * 0.8, f * 0.4, d * 0.7, v * 0.8),
]

const SOUNDS = {
  jump: [0.18, 0.55, [T('square', 190, 520, 0.16, 0.5, { lp: 2200 }), thump(130, 60, 0.08, 0.8), N(0.14, 0.4, { bp: 700, bpTo: 2600, a: 0.02 })]],
  land: [0.16, 0.6, [thump(150, 45, 0.14), N(0.1, 0.7, { lp: 1400, lpTo: 300 }), click(0.3)]],
  swing: [0.2, 0.55, [N(0.19, 1, { bp: 500, bpTo: 3200, q: 2, a: 0.07, k: 4 }), T('sine', 220, 520, 0.16, 0.15, { a: 0.06 })]],
  punch: [0.18, 0.9, [thump(210, 55, 0.15), T('tri', 420, 110, 0.08, 0.6, { dr: 2 }), N(0.07, 0.9, { bp: 1800, bpTo: 500, k: 4 }), click(0.8)], 2],
  hit: [0.16, 0.8, [thump(280, 80, 0.12), N(0.08, 0.8, { bp: 2600, bpTo: 900 }), T('square', 180, 90, 0.07, 0.4, { lp: 1800 }), click()], 2],
  slash: [0.28, 0.8, [N(0.16, 1, { bp: 2500, bpTo: 7000, q: 1.5, a: 0.02 }), N(0.12, 0.7, { at: 0.04, lp: 1800, lpTo: 300 }), ...metal(2100, 0.24, 0.18, 0.02), thump(190, 70, 0.1, 0.5, 0.04)]],
  hurt: [0.26, 0.85, [T('saw', 420, 140, 0.22, 0.8, { lp: 2400, lpTo: 600, vib: [30, 0.06] }), thump(170, 50, 0.18), N(0.09, 0.6, { lp: 3000, lpTo: 500 }), click()], 2],
  ko: [0.75, 0.95, [thump(190, 38, 0.5), N(0.3, 0.8, { lp: 3500, lpTo: 200 }), T('square', 520, 90, 0.6, 0.45, { at: 0.05, lp: 2000, vib: [14, 0.05], k: 3 }), click(1)], 2],
  block: [0.2, 0.75, [thump(230, 90, 0.1), ...metal(520, 0.18, 0.4), N(0.05, 0.7, { bp: 1500 }), click()]],
  parry: [0.55, 0.85, [...metal(1250, 0.52, 0.6), ring(3760, 0.4, 0.2), thump(260, 100, 0.08, 0.6), click(1)]],
  pickup: [0.3, 0.55, [...arp('square', [72, 76, 79, 84], 0.045, 0.14, 0.5), thump(200, 120, 0.06, 0.5), click(0.3)]],
  throw: [0.26, 0.7, [N(0.25, 1, { bp: 1800, bpTo: 350, q: 2, a: 0.03, k: 3 }), thump(170, 70, 0.1, 0.7), T('tri', 500, 180, 0.2, 0.25)]],
  empty: [0.09, 0.45, [click(1), click(0.8, 0.045), ring(1400, 0.04, 0.4), ring(900, 0.04, 0.4, 0.045)]],
  teleport: [0.45, 0.65, [T('sine', 200, 1800, 0.4, 0.6, { a: 0.1, k: 2, vib: [35, 0.25] }), T('saw', 1600, 120, 0.4, 0.3, { lp: 3000, am: [45, 1] }), N(0.4, 0.5, { bp: 500, bpTo: 6000, q: 3, a: 0.2, k: 2 }), thump(120, 50, 0.15, 0.6)]],
  explosion: [1.5, 1, [thump(120, 32, 1.1, 1), T('tri', 260, 55, 0.5, 0.8, { dr: 3 }), N(1.4, 1, { lp: 5000, lpTo: 140, k: 4 }), N(0.35, 0.8, { bp: 900, bpTo: 250 }), crackle(1.1, 0.45, 2500, 0.1), click(1)], 2.6],
  crumble: [0.7, 0.75, [N(0.65, 0.8, { lp: 900, lpTo: 250, am: [19, 0.9], k: 3 }), crackle(0.55, 0.8, 3500), thump(110, 45, 0.3, 0.7), N(0.08, 0.6, { at: 0.18, bp: 800 }), N(0.08, 0.5, { at: 0.34, bp: 1300 }), click()]],
  slam: [0.9, 1, [thump(140, 34, 0.7), T('tri', 320, 70, 0.3, 0.8, { dr: 3 }), N(0.7, 0.8, { lp: 2500, lpTo: 150 }), N(0.12, 0.9, { bp: 1100, bpTo: 400 }), crackle(0.5, 0.3, 3000, 0.08), click(1)], 2.4],
  whoosh: [0.45, 0.7, [N(0.43, 1, { bp: 250, bpTo: 2000, q: 1.8, a: 0.2, k: 4 }), N(0.43, 0.6, { lp: 400, a: 0.2, k: 4 }), T('sine', 90, 180, 0.4, 0.3, { a: 0.2 })]],
  warn: [0.34, 0.65, [...[0, 0.16].flatMap(at => [T('square', 880, 880, 0.12, 0.6, { at, k: 1, lp: 4000 }), T('saw', 440, 440, 0.12, 0.4, { at, k: 1 }), click(0.3, at)])]],
  charge: [0.75, 0.7, [T('saw', 110, 660, 0.72, 0.6, { a: 0.3, k: 0, lp: 600, lpTo: 5000, am: [22, 0.5] }), T('square', 55, 330, 0.72, 0.35, { a: 0.3, k: 0, lp: 1500 }), N(0.72, 0.35, { bp: 400, bpTo: 5000, q: 2, a: 0.5, k: 0 })]],
  boss_roar: [1.4, 1, roar(1.35, 130, 1), 2.4],
  boss_hurt: [0.26, 0.8, [T('saw', 240, 120, 0.22, 0.8, { bp: 700, bpTo: 400, q: 2, dr: 3 }), thump(160, 50, 0.18, 0.9), N(0.1, 0.6, { bp: 1400 }), click()], 2],
  boss_die: [2.4, 1, [...roar(1.6, 150, 0.9), thump(110, 30, 0.9, 1, 1.35), N(1, 0.9, { at: 1.35, lp: 4000, lpTo: 120, k: 4 }), crackle(0.9, 0.5, 2800, 1.4), click(1, 1.35)], 2.4],
  crit: [0.3, 0.8, [...metal(1700, 0.28, 0.5), thump(320, 60, 0.1, 1), click(1)]],
  tink: [0.14, 0.45, [ring(2600, 0.13, 0.6), ring(4100, 0.08, 0.3), click(0.5)]],
  win: [1.6, 0.8, [...arp('square', [60, 64, 67, 72], 0.11, 0.25, 0.35), ...[60, 64, 67, 72, 76].flatMap(m => [T('saw', hz(m), hz(m), 1.1, 0.22, { at: 0.46, k: 2.5, lp: 3500, vib: [6, 0.008] })]), thump(130, 50, 0.3, 0.8, 0.46), N(0.9, 0.2, { at: 0.46, hp: 5000 })]],
  lose: [1.5, 0.75, [...[[55, 0, 0.3], [54, 0.3, 0.3], [53, 0.6, 0.3], [52, 0.9, 0.58]].map(([m, at, d]) => T('saw', hz(m), hz(m) * 0.97, d, 0.6, { at, k: 1.5, lp: 1400, lpTo: 500, vib: [6, at > 0.8 ? 0.03 : 0.008] })), thump(100, 40, 0.3, 0.6, 0.9)]],

  shoot_pistol: [0.24, 0.85, [thump(260, 60, 0.13), N(0.2, 1, { lp: 7000, lpTo: 600, k: 6 }), T('square', 900, 120, 0.06, 0.4), click(1)], 2.4],
  shoot_shotgun: [0.55, 1, [thump(180, 38, 0.4), N(0.5, 1, { lp: 6000, lpTo: 300, k: 5 }), N(0.12, 0.8, { bp: 900 }), crackle(0.2, 0.3, 4000, 0.05), click(1)], 2.8],
  shoot_smg: [0.13, 0.7, [thump(300, 90, 0.08), N(0.11, 1, { lp: 6000, lpTo: 900, hp: 200 }), T('square', 1100, 200, 0.04, 0.35), click(0.9)], 2.2],
  shoot_rifle: [0.32, 0.9, [thump(230, 48, 0.2), N(0.3, 1, { lp: 8000, lpTo: 500, k: 6 }), T('saw', 700, 90, 0.09, 0.5, { dr: 2 }), click(1)], 2.6],
  shoot_sniper: [0.9, 1, [thump(200, 36, 0.4), N(0.85, 0.9, { lp: 8000, lpTo: 250, k: 6 }), N(0.5, 0.25, { at: 0.18, bp: 1200, bpTo: 400, a: 0.03 }), ...metal(1700, 0.3, 0.1, 0.02), click(1)], 2.6],
  shoot_rocket: [0.7, 0.85, [thump(150, 45, 0.25), N(0.68, 0.9, { bp: 500, bpTo: 2200, q: 0.9, a: 0.04, k: 3 }), N(0.6, 0.6, { lp: 500, am: [40, 0.6], k: 3 }), T('saw', 100, 220, 0.5, 0.25, { lp: 800 }), click(0.7)]],
  shoot_grenade: [0.3, 0.85, [thump(320, 70, 0.2), T('tri', 190, 100, 0.22, 0.7, { dr: 2 }), N(0.1, 0.6, { lp: 2000, lpTo: 300 }), ...metal(800, 0.1, 0.15, 0.02), click()]],
  shoot_laser: [0.3, 0.65, [T('saw', 2400, 220, 0.26, 0.6, { lp: 6000, lpTo: 1500 }), T('square', 1210, 105, 0.26, 0.4), thump(220, 80, 0.08, 0.5), click()]],
  shoot_flame: [0.3, 0.6, [N(0.28, 1, { lp: 2200, lpTo: 900, a: 0.05, k: 2, am: [33, 0.5] }), N(0.28, 0.5, { bp: 500, a: 0.05, k: 2 }), crackle(0.25, 0.4, 5000)]],
  shoot_ice: [0.35, 0.65, [...arp('sine', [96, 91, 100, 88], 0.028, 0.18, 0.4, { lp: 0 }), N(0.3, 0.6, { hp: 4000 }), thump(200, 70, 0.1, 0.6), click()]],
  shoot_bow: [0.28, 0.7, [T('tri', 190, 140, 0.2, 0.9, { vib: [38, 0.1] }), N(0.16, 0.6, { bp: 3000, bpTo: 900, a: 0.02 }), thump(250, 90, 0.07, 0.6), click()]],
  shoot_saw: [0.42, 0.7, [T('saw', 210, 330, 0.4, 0.6, { a: 0.03, k: 2, dr: 3, am: [70, 0.7], lp: 4000 }), N(0.38, 0.45, { bp: 3200, q: 3, am: [70, 1], k: 2 }), thump(150, 60, 0.1, 0.6)]],
  zap: [0.3, 0.7, [T('square', 1500, 300, 0.26, 0.5, { vib: [90, 0.5], lp: 5000 }), N(0.28, 0.8, { hp: 1500, am: [60, 1] }), thump(180, 60, 0.12, 0.6), click(1)], 2.4],
  boing: [0.45, 0.65, [T('sine', 140, 420, 0.42, 0.9, { vib: [17, 0.28], k: 4 }), T('tri', 280, 840, 0.3, 0.25, { vib: [17, 0.28] }), click(0.3)]],
  splash: [0.6, 0.7, [N(0.55, 1, { bp: 2500, bpTo: 500, a: 0.01 }), N(0.4, 0.7, { lp: 700, lpTo: 200 }), thump(130, 50, 0.2, 0.7), ...[0.1, 0.19, 0.3].map((at, i) => T('sine', 500 + i * 170, 1100 + i * 200, 0.07, 0.25, { at }))]],
  hiss: [0.6, 0.5, [N(0.58, 1, { hp: 3500, a: 0.06, k: 3, am: [13, 0.3] }), N(0.55, 0.35, { bp: 1800, bpTo: 1100, q: 3, a: 0.08, k: 3 })]],
  roar_big: [2, 1, [...roar(1.95, 90, 1), N(1.8, 0.5, { lp: 1500, lpTo: 300, a: 0.2, k: 2 })], 2.8],
  freeze: [0.7, 0.65, [...arp('sine', [84, 91, 96, 98, 103], 0.07, 0.35, 0.35, { lp: 0 }), N(0.6, 0.45, { hp: 5000, am: [25, 0.9], a: 0.1, k: 2 }), crackle(0.4, 0.5, 6000), thump(160, 60, 0.15, 0.4)]],
  rumble: [1.5, 0.85, [N(1.45, 1, { lp: 180, a: 0.25, k: 2, am: [11, 0.5] }), N(1.45, 0.4, { bp: 450, q: 1.5, a: 0.3, k: 2, am: [17, 0.8] }), T('saw', 48, 40, 1.45, 0.45, { a: 0.3, k: 1.5, lp: 350, dr: 2 }), crackle(1.2, 0.18, 2000, 0.2)], 2],
  engine: [0.9, 0.6, [T('saw', 72, 96, 0.88, 0.8, { a: 0.1, k: 1, lp: 1200, dr: 2.5, am: [24, 0.7] }), T('square', 145, 192, 0.88, 0.35, { a: 0.1, k: 1, lp: 2000, am: [24, 0.8] }), N(0.88, 0.3, { bp: 700, a: 0.1, k: 1, am: [24, 1] })]],
  missile: [0.8, 0.7, [N(0.78, 0.8, { bp: 2500, bpTo: 700, q: 1.2, a: 0.05, k: 2 }), T('saw', 900, 420, 0.75, 0.25, { lp: 2500, vib: [20, 0.04], k: 2 }), N(0.6, 0.6, { lp: 500, am: [45, 0.7] }), thump(160, 50, 0.15, 0.8), click()]],
  laser_beam: [0.9, 0.75, [T('saw', 220, 215, 0.88, 0.6, { a: 0.03, k: 1.2, dr: 2, lp: 4000, am: [55, 0.5] }), T('square', 443, 436, 0.88, 0.4, { k: 1.2, lp: 3500 }), N(0.88, 0.45, { bp: 3000, q: 1.5, k: 1.5, am: [80, 0.8] }), thump(140, 55, 0.3, 0.7), click(0.8)]],
  laser_charge: [1, 0.6, [T('sine', 200, 2200, 0.98, 0.6, { a: 0.5, k: 0, am: [18, 0.6] }), T('saw', 100, 1100, 0.98, 0.35, { a: 0.6, k: 0, lp: 3000 }), N(0.98, 0.3, { bp: 800, bpTo: 7000, q: 4, a: 0.8, k: 0 })]],
  bell: [2, 0.7, [...[[1, 1], [2.01, 0.6], [2.76, 0.45], [5.4, 0.2], [0.5, 0.4]].map(([r, v]) => ring(330 * r, 1.95 / Math.max(1, r * 0.7), v)), click(0.6)]],
  thunder: [1.8, 1, [N(0.15, 1, { hp: 1000, k: 3 }), N(1.75, 1, { at: 0.04, lp: 3000, lpTo: 100, k: 3, am: [9, 0.7] }), thump(90, 30, 1.3, 0.9, 0.05), crackle(0.8, 0.5, 4000, 0.02), click(1)], 2.6],
  pop: [0.1, 0.6, [T('sine', 260, 900, 0.07, 1, { k: 3 }), click(0.6), N(0.05, 0.3, { bp: 1500 })]],
  bite: [0.25, 0.85, [N(0.05, 1, { bp: 1600, q: 1.5 }), N(0.09, 0.8, { at: 0.07, lp: 2500, lpTo: 400 }), thump(190, 60, 0.12, 1, 0.065), T('saw', 150, 70, 0.14, 0.5, { at: 0.06, lp: 900, dr: 3 }), click(0.9, 0.065)], 2],
  web: [0.35, 0.65, [N(0.3, 0.9, { bp: 4000, bpTo: 900, q: 3, a: 0.015 }), T('tri', 800, 200, 0.28, 0.35, { vib: [55, 0.15] }), thump(220, 90, 0.07, 0.5)]],
  step: [0.1, 0.5, [thump(120, 50, 0.09), N(0.05, 0.6, { lp: 1800, lpTo: 400 }), click(0.2)]],
  ui_move: [0.06, 0.3, [T('tri', 660, 660, 0.05, 1), click(0.2)]],
  ui_ok: [0.2, 0.45, [...arp('square', [72, 79], 0.06, 0.13, 0.6), thump(180, 90, 0.06, 0.6), click(0.4)]],
  ui_back: [0.18, 0.4, [...arp('square', [72, 65], 0.055, 0.12, 0.6), click(0.3)]],
}
export const NAMES = Object.keys(SOUNDS)

// ---- instruments: f = note Hz ----
const INST = {
  bass: f => [0.6, 0.8, [T('saw', f, f, 0.6, 0.7, { lp: 1800, lpTo: 250, k: 2.5 }), T('sine', f, f, 0.6, 0.8, { k: 2 }), T('square', f * 2, f * 2, 0.15, 0.2, { lp: 1500 })]],
  dirt: f => [0.4, 0.75, [T('saw', f, f, 0.4, 1, { lp: 2800, lpTo: 500, dr: 4, k: 2 }), T('square', f * 1.006, f * 1.006, 0.4, 0.5, { lp: 1200, k: 2 }), T('sine', f, f, 0.4, 0.5, { k: 2 })], 3],
  power: f => [1.4, 0.6, [1, 1.498, 2.003].map(r => T('saw', f * r, f * r, 1.4, 0.5, { lp: 3200, lpTo: 1200, k: 2, hp: 90 })), 4],
  pad: f => [2.6, 0.5, [0.996, 1.004, 2].map(r => T('saw', f * r, f * r, 2.6, r === 2 ? 0.15 : 0.5, { a: 0.25, k: 1.2, lp: 1600, hp: 120 }))],
  choir: f => [2.6, 0.55, [0.997, 1.003].flatMap(r => [T('saw', f * r, f * r, 2.6, 0.6, { a: 0.35, k: 1, bp: 800, q: 3, vib: [5, 0.006] }), T('saw', f * r * 2, f * r * 2, 2.6, 0.2, { a: 0.35, k: 1, bp: 1200, q: 4, vib: [6, 0.006] })])],
  brass: f => [1.4, 0.65, [0.995, 1.005, 0.5].map(r => T('saw', f * r, f * r, 1.4, 0.5, { a: 0.05, k: 1.3, lp: 900, lpTo: 3000, dr: 1.5 }))],
  lead: f => [1, 0.55, [T('square', f, f, 1, 0.6, { a: 0.008, k: 2, lp: 3500, vib: [6, 0.006] }), T('saw', f * 1.007, f * 1.007, 1, 0.4, { a: 0.008, k: 2, lp: 4500 })]],
  saw: f => [0.7, 0.55, [0.99, 1, 1.01].map(r => T('saw', f * r, f * r, 0.7, 0.5, { lp: 7000, lpTo: 1800, k: 2.5 }))],
  bell: f => [1.4, 0.55, [ring(f, 1.4, 1), ring(f * 2.76, 0.5, 0.35), ring(f * 5.4, 0.2, 0.15), ring(f * 1.003, 1.4, 0.4)]],
  pluck: f => [0.5, 0.65, [T('tri', f, f, 0.5, 1, { a: 0.002, k: 6 }), ring(f * 4, 0.08, 0.35), click(0.15)]],
  whistle: f => [0.8, 0.45, [T('sine', f, f, 0.8, 1, { a: 0.03, k: 1.5, vib: [6, 0.014] }), ring(f * 2, 0.5, 0.08)]],
}
const DRUMS = {
  k: [0.35, 0.95, [thump(170, 44, 0.33), T('tri', 320, 80, 0.05, 0.5), click(0.5)], 2],
  s: [0.25, 0.75, [N(0.23, 1, { hp: 1200, lp: 8000 }), T('tri', 240, 160, 0.12, 0.8), click(0.6)], 1.8],
  h: [0.06, 0.3, [N(0.055, 1, { hp: 7000, k: 4 })]],
  o: [0.3, 0.3, [N(0.29, 1, { hp: 6500, k: 3 })]],
  c: [0.22, 0.6, [0, 0.012, 0.024].map(at => N(at < 0.02 ? 0.02 : 0.18, 1, { at, bp: 1500, q: 1.2 }))],
  t: [0.45, 0.8, [thump(150, 75, 0.43), T('tri', 210, 100, 0.2, 0.5), N(0.08, 0.4, { lp: 2000 })]],
  m: [0.3, 0.45, [...metal(430, 0.28, 0.7), N(0.06, 0.8, { bp: 3500 })], 2.5],
  x: [1.4, 0.4, [N(1.4, 1, { hp: 3500, k: 4 }), ...metal(3100, 0.8, 0.15)]],
}

// ---- songs ----
// One part = 4 bars of 16 sixteenths. ch: chord root (scale degree) per bar.
// Drum strings: x = hit. Note strings: digit = scale steps above the bar's chord root, - = hold, . = rest.
// comp: x = chord. A list of strings is cycled over the bars. form = order of the parts.
const MINOR = [0, 2, 3, 5, 7, 8, 10], MAJOR = [0, 2, 4, 5, 7, 9, 11], PHRYG = [0, 1, 3, 5, 7, 8, 10], HARM = [0, 2, 3, 5, 7, 8, 11], DORIAN = [0, 2, 3, 5, 7, 9, 10]

const SONGS = {
  menu: {
    bpm: 98, root: 48, scale: MAJOR, swing: 0.3, bass: 'bass', comp: 'pluck', lead: 'whistle', form: 'IABAACAB',
    parts: {
      I: { ch: [0, 5, 1, 4], h: '..x...x...x...x.', b: '0.....4.0.....2.', p: '....x.......x...' },
      A: { ch: [0, 5, 1, 4], k: 'x.......x.x.....', c: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: '0..0..4.7..4..2.', p: '....x..x....x...', l: ['4-..2.4.7--.....', '....5.4.2---....', '3-..1.3.5-..7...', '6.4.2.1.0--.....'] },
      B: { ch: [3, 2, 1, 4], k: 'x..x....x.......', c: '....x.......x...', h: '..x...x...x...xx', b: '0...2...4...5.4.', p: 'x.......x..x....', l: ['7.7.....4-..5.4.', '2---....4.2.....', '5.5.....7-..9.7.', '4.....2.1---....'] },
      C: { ch: [5, 3, 0, 4], k: 'x.......x.......', s: '............x...', h: 'x...x...x...x...', m: '..........x.....', b: '0.......4...2...', p: '..x...x...x...x.', li: 'pluck', l: ['0.2.4.7.9.7.4.2.', '0.......7.......', '4.2.0.2.4.4.4...', '1.3.5.6.8.....7.'] },
    },
  },
  fight1: { // dojo rock, E minor
    bpm: 144, root: 40, scale: MINOR, bass: 'bass', comp: 'power', lead: 'lead', form: 'IAABACBB',
    parts: {
      I: { ch: [0, 0, 5, 6], k: 'x.......x.......', h: 'x.x.x.x.x.x.x.x.', b: '0.0.0.0.0.0.0.0.', p: 'x---------------' },
      A: { ch: [0, 0, 5, 6], k: 'x.....x.x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: '0.0.0.0.0.0.2.3.', p: 'x--.x--.....x-..', l: ['0.2.3.4---3.2.0.', '................', '4.4.3.2.3---....', '2.3.4.6.7-------'] },
      B: { ch: [3, 5, 2, 6], k: 'x..x..x.x..x..x.', s: '....x.......x...', o: '..x...x...x...x.', b: '0.00.00.0.00.04.', p: 'x-----..x-----..', l: ['7---6.4.7---9---', '9.7.6.4.6-------', '4.6.7-..9.7.6...', '7-------8---9---'] },
      C: { ch: [0, 5, 3, 4], k: 'x.......x.......', s: '....x.......x.x.', t: '..........x.x.x.', h: 'x...x...x...x...', b: '0-------0---4---', p: 'x-------x-------', li: 'brass', l: ['4-------7-------', '6-------4-------', '3---4---6---7---', '8-------7---6---'] },
    },
  },
  fight2: { // creepy and icy, C# phrygian
    bpm: 134, root: 37, scale: PHRYG, bass: 'bass', comp: 'pad', lead: 'bell', form: 'IAABACAB',
    parts: {
      I: { ch: [0, 1, 0, 1], k: 'x..x............', h: '....x.......x...', b: '0..0............', p: 'x---------------', l: ['7.......8.......', '....9.......8...'] },
      A: { ch: [0, 1, 0, 6], k: 'x..x......x..x..', s: '....x.......x...', h: 'x.xxx.x.x.xxx.x.', b: '0..0..0...0.1...', p: 'x---------------', l: ['7...4...8...7...', '4.....2.3.......', '7...4...9...8...', '7.8.7.6.4-------'] },
      B: { ch: [5, 1, 3, 0], k: 'x...x...x...x...', c: '....x.......x...', o: '..x...x...x...x.', b: '0.0.7.0.0.0.7.0.', p: 'x-------x-------', l: ['0247024702470247', '9.7.4.2.........', '0247024702470247', '8.7.8.9.7-------'] },
      C: { ch: [1, 1, 0, 0], k: 'x..........x....', m: '........x.......', h: 'xx..xx..xx..xx..', b: '0-----------1---', p: 'x---------------', ci: 'choir', l: ['........9...8...', '7---------------', '....4...5...4...', '8-------7-------'] },
    },
  },
  fight3: { // heavy industrial, C phrygian
    bpm: 138, root: 36, scale: PHRYG, bass: 'dirt', comp: 'power', lead: 'brass', form: 'IAABCABC',
    parts: {
      I: { ch: [0, 0, 0, 0], k: 'x...x...x...x...', m: '....x.......x..x', b: '0.0...0.0.0...1.' },
      A: { ch: [0, 0, 1, 0], k: 'x...x...x...x.x.', s: '....x.......x...', m: '..x....x..x....x', h: 'xxxxxxxxxxxxxxxx', b: '00.00.001.00.03.', p: 'x-.x-.....x-....' },
      B: { ch: [0, 5, 6, 1], k: 'x..x..x.x..x..x.', s: '....x.......x...', o: '..x...x...x...x.', m: '......x.......x.', b: '0.000.000.000.00', p: 'x--.....x--.....', l: ['7-----..8-7-....', '4-------3-4-....', '6-----..7-6-....', '7-------8-------'] },
      C: { ch: [3, 3, 1, 1], k: 'x.........x.....', s: '........x.......', m: 'x..x..x..x..x.x.', t: '............xxxx', b: '0---....0---..4.', p: 'x-------........', ci: 'power', li: 'saw', l: ['0.0.4.0.0.0.5.4.', '0.0.4.0.0.0.7.5.', '0.0.2.0.0.0.4.2.', '7.5.4.2.1.0.1.0.'] },
    },
  },
  fight4: { // sharp synth, F# minor
    bpm: 164, root: 42, scale: MINOR, bass: 'dirt', comp: 'pad', lead: 'saw', form: 'IABAACBB',
    parts: {
      I: { ch: [0, 5, 2, 6], k: 'x...x...x...x...', h: '..x...x...x...x.', p: 'x---------------', l: ['0.4.7.4.0.4.7.4.'] },
      A: { ch: [0, 5, 2, 6], k: 'x...x...x...x...', c: '....x.......x...', o: '..x...x...x...x.', b: '..0...0...0...07', p: 'x-------........', l: ['7..7..4.7..9..8.', '7..4..2.4-......', '7..7..4.9..8..7.', '6.7.8.9.7---....'] },
      B: { ch: [3, 4, 5, 6], k: 'x...x...x...x...', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', b: '0.70.70.70.70.70', p: 'x--.x--.x--.x--.', ci: 'saw', l: ['7-9-7-4-7-9-b-9-', '9-7-6-4-6---....', '4.7.9.7.4.7.9.7.', '7-8-9-7-8-9-9---'] },
      C: { ch: [5, 5, 6, 6], k: 'x.........x.....', s: '....x.......x...', h: '..x...x...x...x.', b: '0-------0-------', p: 'x---------------', li: 'bell', l: ['4...2...0...2...', '4.......7.......', '3...2...1...3...', '4---5---6---7---'] },
    },
  },
  final: { // epic, D harmonic minor; layers come in
    bpm: 152, root: 38, scale: HARM, bass: 'bass', comp: 'pad', lead: 'brass', form: 'IJAABACC',
    parts: {
      I: { ch: [0, 0, 5, 4], t: 'x.......x.....x.', b: '0---------------', p: 'x---------------', ci: 'choir' },
      J: { ch: [0, 0, 5, 4], k: 'x.......x.......', t: '....x.......x.xx', b: '0.0.0.0.0.0.0.0.', p: 'x---------------', li: 'bell', l: ['7...4...2...4...', '7...4...9...7...', '7...4...2...4...', '8-------6-------'] },
      A: { ch: [0, 5, 3, 4], k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: '0.00.00.0.00.07.', p: 'x-------x-------', l: ['4-----4.7-------', '7---6---4-------', '4-----4.7---9---', '8-------6-------'] },
      B: { ch: [5, 6, 0, 0], k: 'x..x..x.x..x..x.', s: '....x.......x...', o: '..x...x...x...x.', b: '0.0.7.0.0.0.7.0.', p: 'x---x---x---x---', ci: 'choir', l: ['9---7---9---b---', '8---6---8---a---', '7.7.9.7.b-------', 'b---a---9---7---'] },
      C: { ch: [5, 3, 4, 0], k: 'x...x...x...x.x.', s: '....x.......x.xx', t: '......xx......xx', o: 'x.x.x.x.x.x.x.x.', b: '0000000000000000', p: 'x-----..x-----..', ci: 'choir', l: ['7-9-b---9-7-9---', '7-9-7---4-------', '8---6---8---b---', '7---------------'] },
    },
  },
}
export const TRACKS = Object.keys(SONGS)
export const SCALES = Object.fromEntries(TRACKS.map(n => [n, { root: SONGS[n].root, scale: SONGS[n].scale, bpm: SONGS[n].bpm }]))

/** All notes and hits of one bar: { step, drum } or { step, inst, midi, len, vel } */
export function barEvents(name, bar) {
  const song = SONGS[name], total = song.form.length * 4
  bar %= total
  const part = song.parts[song.form[bar >> 2]], i = bar % 4, out = []
  const pick = v => Array.isArray(v) ? v[i % v.length] : v
  const midi = (deg, oct) => song.root + 12 * (oct + Math.floor(deg / 7)) + song.scale[deg % 7]
  for (const drum in DRUMS) {
    const s = pick(part[drum])
    if (s) for (let step = 0; step < 16; step++) if (s[step] === 'x') out.push({ step, drum })
  }
  // fill at the end of a part, crash at the start of one
  if (i === 3 && part.s) for (const step of [13, 14, 15]) out.push({ step, drum: step === 15 ? 't' : 's' })
  if (i === 0 && part.k && bar % 8 === 0) out.push({ step: 0, drum: 'x' })
  // power = root + true fifth: songs must not put one on a diminished degree (audio.html checks)
  const notes = (s, inst, oct, vel, chord) => {
    if (!s) return
    for (let step = 0; step < 16; step++) {
      const c = s[step]
      if (c === '.' || c === '-') continue
      let len = 1
      while (s[step + len] === '-') len++
      const root = part.ch[i]
      if (!chord) out.push({ step, inst, midi: midi(root + parseInt(c, 36), oct), len, vel })
      else if (inst === 'power') out.push({ step, inst, midi: midi(root, 0), len, vel: vel * 1.3 })
      else for (const d of [0, 2, 4]) out.push({ step, inst, midi: midi(root + d, oct + 1), len, vel: vel * 0.55 })
    }
  }
  notes(pick(part.b), song.bass, 0, 0.8)
  notes(pick(part.p), part.ci || song.comp, 0, 0.5, true)
  notes(pick(part.l), part.li || song.lead, 2, 0.55)
  return out
}
export const barCount = name => SONGS[name].form.length * 4

// ---- buffers ----
const SFX_SR = 32000, INST_SR = 22050
const cache = new Map()
const keyOf = e => e.drum ? 'd:' + e.drum : `i:${e.inst}:${e.midi}`
function spec(key) {
  if (key[1] !== ':') return [SOUNDS[key], SFX_SR]
  const [type, id, midi] = key.split(':')
  return type === 'd' ? [DRUMS[id], SFX_SR] : [INST[id](hz(+midi)), INST_SR]
}
/** Renders one buffer in slices. */
function* make(ctx, key) {
  const [s, sr] = spec(key), data = yield* render(s, sr)
  if (!cache.has(key)) {
    const b = ctx.createBuffer(1, data.length, sr)
    b.getChannelData(0).set(data)
    cache.set(key, b)
  }
}
export function buffer(ctx, key) {
  if (!cache.has(key)) { const g = make(ctx, key); while (!g.next().done); }
  return cache.get(key)
}
const trackKeys = name => [...new Set(Array.from({ length: barCount(name) }, (_, i) => barEvents(name, i).map(keyOf)).flat())]

// ---- engine: works on a live or an offline context ----
const DUCKS = { explosion: 0.35, boss_roar: 0.4, boss_die: 0.3, roar_big: 0.3, slam: 0.55, thunder: 0.5 }

export function createEngine(ctx) {
  const gain = (to, v = 1) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g }
  // limiter, then a soft ceiling below 1: nothing can clip
  const clip = ctx.createWaveShaper(), curve = new Float32Array(2049)
  for (let i = 0; i <= 2048; i++) {
    const x = i / 1024 - 1, a = Math.abs(x)
    curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27))
  }
  clip.curve = curve
  clip.connect(ctx.destination)
  const comp = ctx.createDynamicsCompressor()
  for (const [p, v] of [['threshold', -6], ['knee', 6], ['ratio', 12], ['attack', 0.003], ['release', 0.18]]) comp[p].value = v
  comp.connect(clip)
  const sfx = gain(comp), music = gain(comp), duck = gain(music)
  const last = {}
  let voices = []

  function source(key, dest, when, rate, vol) {
    const s = ctx.createBufferSource(), g = ctx.createGain()
    s.buffer = buffer(ctx, key)
    s.playbackRate.value = rate
    g.gain.value = vol
    s.connect(g).connect(dest)
    s.onended = () => g.disconnect()
    s.start(when)
    return { s, g, end: when + s.buffer.duration / rate }
  }

  return {
    sfx, music,
    play(name, volume = 1, pitch = 1, when = ctx.currentTime) {
      if (!SOUNDS[name] || when - last[name] < 0.025) return false
      last[name] = when
      voices = voices.filter(v => v.end > when)
      if (voices.length >= 24) voices.shift().s.stop(when)
      voices.push(source(name, sfx, when, pitch * (0.94 + looksRandom() * 0.12), volume * 0.75))
      if (DUCKS[name]) {
        duck.gain.cancelScheduledValues(when)
        duck.gain.setTargetAtTime(DUCKS[name], when, 0.02)
        duck.gain.setTargetAtTime(1, when + 0.35, 0.3)
      }
      return true
    },
    /** A track that starts at time t0; call pump(until) again and again. */
    track(name, t0) {
      const out = gain(duck), song = SONGS[name], step = 15 / song.bpm
      let n = 0, events = null
      return {
        out,
        pump(until) {
          let time = t0 + n * step
          if (time < ctx.currentTime - 0.1) { t0 += ctx.currentTime - time; time = ctx.currentTime } // timer slept: go on from now
          for (; time < until; time = t0 + ++n * step) {
            const s = n % 16
            if (!s || !events) events = barEvents(name, n >> 4)
            const when = time + (s % 2 ? (song.swing || 0) * step : 0)
            for (const e of events) {
              if (e.step !== s) continue
              if (e.drum) { source(keyOf(e), out, when, 1, e.drum === 'h' && s % 4 ? 0.5 : 0.75); continue }
              const v = source(keyOf(e), out, when, 1, e.vel * 0.6), off = when + e.len * step
              if (off < v.end) { v.g.gain.setValueAtTime(e.vel * 0.6, off); v.g.gain.linearRampToValueAtTime(0, off + 0.05); v.s.stop(off + 0.06) }
            }
          }
        },
      }
    },
  }
}

// ---- live ----
let ctx = null, engine = null, wanted = null, playing = null, timer = 0, busy = false
const queue = [] // keys still to render, urgent ones first

// Renders for at most 6 ms, then gives the page back.
let job = null
function work() {
  const t = performance.now()
  while (performance.now() - t < 6) {
    if (!job) {
      let key
      while ((key = queue.shift()) && cache.has(key));
      if (!key) { busy = false; return }
      job = make(ctx, key)
    }
    if (job.next().done) job = null
  }
  setTimeout(work, 4)
}
function need(keys, first) {
  queue[first ? 'unshift' : 'push'](...keys)
  if (!busy) { busy = true; setTimeout(work, 0) }
}

let waiting = null // { name, keys } of the track still being rendered
function tick() {
  if (ctx.state !== 'running') return
  const now = ctx.currentTime
  engine.sfx.gain.value = Game.save.sfx
  engine.music.gain.value = Game.save.music * (Game.paused ? 0.25 : 0.6)
  if ((playing?.name ?? null) !== wanted) {
    if (playing) {
      const old = playing.track.out
      old.gain.setTargetAtTime(0, now, 0.12)
      setTimeout(() => old.disconnect(), 900)
      playing = null
    }
    if (wanted) {
      if (waiting?.name !== wanted) { waiting = { name: wanted, keys: trackKeys(wanted) }; need(waiting.keys, true) }
      if (waiting.keys.every(k => cache.has(k))) playing = { name: wanted, track: engine.track(wanted, now + 0.08) }
    }
  }
  playing?.track.pump(now + 0.25)
}

function start() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext
  if (!AC) return false
  ctx = new AC()
  engine = createEngine(ctx)
  engine.sfx.gain.value = Game.save.sfx
  need(['ui_move', 'ui_ok', 'ui_back', 'jump', 'land', 'swing', 'punch', 'hit', ...NAMES])
  timer = setInterval(tick, 40)
  globalThis.document?.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}))
  return true
}

export const Sfx = {
  /** Call on the first touch or key: browsers block sound before that. */
  unlock() {
    if (!ctx && !start()) return
    if (ctx.state === 'running' || globalThis.document?.hidden) return
    ctx.resume().catch(() => {})
    // iPhone wants a sound started inside the gesture
    const s = ctx.createBufferSource()
    s.buffer = ctx.createBuffer(1, 1, 22050)
    s.connect(ctx.destination)
    s.start()
  },
  /** pitch 1 = normal */
  play(name, volume = 1, pitch = 1) {
    if (ctx?.state !== 'running' || Game.save.sfx <= 0) return
    engine.sfx.gain.value = Game.save.sfx
    engine.play(name, volume, pitch)
  },
  /** Loops a track; same name again = goes on; null = silence. */
  music(track) {
    wanted = SONGS[track] ? track : null
  },
}
