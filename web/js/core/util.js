// Small math, colour and canvas helpers. Points are plain {x, y}. Colours are "#rrggbb".
export const TAU = Math.PI * 2
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v
export const lerp = (a, b, t) => a + (b - a) * t
export const toward = (v, to, by) => Math.abs(to - v) <= by ? to : v + Math.sign(to - v) * by
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a)
export const pick = list => list[Math.floor(Math.random() * list.length)]
export const P = (x, y) => ({ x, y })
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x)
export const polar = (angle, r = 1) => ({ x: Math.cos(angle) * r, y: Math.sin(angle) * r })
export const norm = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l } }
export const limit = (x, y, max) => { const l = Math.hypot(x, y); return l > max ? { x: x / l * max, y: y / l * max } : { x, y } }
/** A narrow glowing eye, w = half its width, s = which side of the face (-1, 1): the inner end hangs down. */
export function slit(ctx, x, y, w, s, color, shine = 1) {
  if (shine) glow(ctx, x, y, w * 2.6, color, 0.8 * shine)
  poly(ctx, [x - s * w * 1.2, y + w * 0.5, x + s * w * 1.25, y - w * 0.65, x + s * w * 0.7, y + w * 0.5, x - s * w * 0.3, y + w * 0.72], '#0c0c14')
  poly(ctx, [x - s * w * 0.8, y + w * 0.36, x + s * w * 0.95, y - w * 0.36, x + s * w * 0.5, y + w * 0.3, x - s * w * 0.2, y + w * 0.48], shine ? color : '#4a4550')
  if (shine) circle(ctx, x + s * w * 0.18, y + w * 0.12, w * 0.17, '#ffffff')
}
/** Hurt shape of an oval, long side rx turned by a. */
export const oval = (x, y, rx, ry, a = 0) => {
  const d = Math.abs(rx - ry), b = rx > ry ? a : a + Math.PI / 2, c = Math.cos(b) * d, s = Math.sin(b) * d
  return { x: x - c, y: y - s, x2: x + c, y2: y + s, r: Math.min(rx, ry) }
}
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
export const lerpP = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) })

// Eases for Boss.over() / Boss.move(): t 0..1 -> 0..1
export const ease = {
  lin: t => t, in: t => t * t, out: t => 1 - (1 - t) * (1 - t), io: t => t * t * (3 - 2 * t),
  in3: t => t * t * t, out3: t => 1 - (1 - t) * (1 - t) * (1 - t),
  back: t => 1 + (2.7 * (t - 1) + 1.7) * (t - 1) * (t - 1),
}

const hexes = new Map()
const rgb = hex => {
  let c = hexes.get(hex)
  if (!c) {
    const n = parseInt(hex.slice(1), 16)
    if (hex.length !== 7 || Number.isNaN(n)) throw new Error('colour must be #rrggbb: ' + hex)
    hexes.set(hex, c = [n >> 16, n >> 8 & 255, n & 255])
    if (hexes.size > 3000) hexes.clear()
  }
  return c
}
/** colour with see-through 0..1 */
export const alpha = (hex, a) => { const c = rgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${clamp(a, 0, 1).toFixed(3)})` }
/** blend of two colours */
export const mix = (a, b, t) => {
  if (t <= 0) return a
  if (t >= 1) return b
  const p = rgb(a), q = rgb(b), f = i => Math.round(lerp(p[i], q[i], t))
  return '#' + (1 << 24 | f(0) << 16 | f(1) << 8 | f(2)).toString(16).slice(1)
}
export const darker = (c, t) => mix(c, '#000000', t)
export const lighter = (c, t) => mix(c, '#ffffff', t)

const glows = new Map()
/** Soft additive light. Cheap: a cached picture. Use it for everything that shines. */
export function glow(ctx, x, y, r, color, a = 1) {
  if (r <= 0 || a <= 0) return
  let s = glows.get(color)
  if (!s) {
    if (glows.size > 150) glows.clear()
    s = document.createElement('canvas')
    s.width = s.height = 64
    const c = s.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, alpha(color, 0.9)); g.addColorStop(0.3, alpha(color, 0.42)); g.addColorStop(0.65, alpha(color, 0.1)); g.addColorStop(1, alpha(color, 0))
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
    glows.set(color, s)
  }
  const op = ctx.globalCompositeOperation, ga = ctx.globalAlpha
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = ga * Math.min(a, 1)
  ctx.drawImage(s, x - r, y - r, r * 2, r * 2)
  ctx.globalCompositeOperation = op
  ctx.globalAlpha = ga
}
export function circle(ctx, x, y, r, fill) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(x, y, Math.max(0, r), 0, TAU)
  ctx.fill()
}
/** pts: [x, y, x, y, ...] */
export function poly(ctx, pts, fill, stroke, width = 3) {
  ctx.beginPath()
  ctx.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1])
  ctx.closePath()
  if (fill) { ctx.fillStyle = fill; ctx.fill() }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke() }
}
/** Open line with round ends through [x, y, x, y, ...] */
export function line(ctx, pts, color, width) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1])
  ctx.stroke()
}
export function box(ctx, x, y, w, h, r, fill, stroke, width = 3) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
  if (fill) { ctx.fillStyle = fill; ctx.fill() }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke() }
}
