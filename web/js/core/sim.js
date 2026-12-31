// Makes the fight run the same on every phone: online play sends only buttons, each device computes the rest.
// Browsers differ in the last digit of sin, cos, .. and in Math.random, so both are replaced. + - * / and sqrt are exact everywhere.
// In fight code: no `**`, no Math.pow, no random sort, nothing that depends on the device.
const nativeRandom = Math.random
let running = 0, seed = 1

/** Runs fight code: random numbers come from the shared seed. */
export function sim(fn) {
  running++
  try { return fn() } finally { running-- }
}
export const setSeed = s => { seed = s | 0 }
export const newSeed = () => nativeRandom() * 2 ** 31 | 0
/** Random for looks only (their number may differ between devices). */
export const looksRandom = (a = 1, b) => b === undefined ? nativeRandom() * a : a + nativeRandom() * (b - a)

Math.random = () => {
  if (!running) return nativeRandom()
  seed = seed + 0x6D2B79F5 | 0
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
  return ((t ^ t >>> 14) >>> 0) / 4294967296
}

// ---- after fdlibm ----
const ksin = x => { const z = x * x; return x + x * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10))))) }
const kcos = x => { const z = x * x; return 1 - z / 2 + z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 - z * 1.13596475577881948265e-11))))) }
const wave = (x, q) => {
  const n = Math.round(x * 0.6366197723675814), y = x - n * 1.57079632673412561417 - n * 6.07710050650619224932e-11
  const i = n + q & 3, v = i & 1 ? kcos(y) : ksin(y)
  return i & 2 ? -v : v
}
const AT = [3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.11111104054623557880e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2, 6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2, -3.65315727442169155270e-2, 1.62858201153657823623e-2]
const atan = x => { // x >= 0
  let base = 0
  if (x > 2.4375) { base = Math.PI / 2; x = -1 / x }
  else if (x > 1.1875) { base = 9.82793723247329054082e-1; x = (x - 1.5) / (1 + 1.5 * x) }
  else if (x > 0.6875) { base = Math.PI / 4; x = (x - 1) / (x + 1) }
  else if (x > 0.4375) { base = 4.63647609000806093515e-1; x = (2 * x - 1) / (2 + x) }
  const z = x * x
  let s = 0
  for (let i = 10; i >= 0; i--) s = s * z + AT[i]
  return base + (x - x * z * s)
}
Math.sin = x => wave(x, 0)
Math.cos = x => wave(x, 1)
Math.atan2 = (y, x) => {
  if (!y) return x < 0 || Object.is(x, -0) ? Object.is(y, -0) ? -Math.PI : Math.PI : y
  const a = x ? atan(Math.abs(y / x)) : Math.PI / 2, b = x < 0 ? Math.PI - a : a
  return y < 0 ? -b : b
}
Math.acos = x => Math.atan2(Math.sqrt(1 - x * x), x)
Math.hypot = (x, y = 0, z = 0) => Math.sqrt(x * x + y * y + z * z)
Math.exp = x => {
  if (x < -700) return 0
  if (x > 700) return Infinity
  const k = Math.round(x / Math.LN2), r = x - k * Math.LN2
  let s = 1
  for (let i = 13; i > 0; i--) s = 1 + s * r / i
  for (let i = Math.abs(k); i > 0; i--) s *= k > 0 ? 2 : 0.5
  return s
}

const buf = new DataView(new ArrayBuffer(8))
/** One number for the whole state of a fight; equal on all devices or something is wrong. */
export function checksum(arena) {
  let h = seed
  const add = v => { buf.setFloat64(0, +v || 0); h = Math.imul(h ^ buf.getInt32(0), 0x01000193); h = Math.imul(h ^ buf.getInt32(4), 0x01000193) }
  const w = arena.world
  for (const f of arena.fighters) { add(f.x); add(f.y); add(f.hp); add(f.lives) }
  for (const list of [w.enemies, w.shots, w.pickups]) { add(list.length); for (const o of list) { add(o.x); add(o.y); add(o.hp) } }
  return h
}
