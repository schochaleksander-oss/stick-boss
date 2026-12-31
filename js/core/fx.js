// Shake, hit stop, sparks, smoke, rings, words and attack warnings.
import { Game } from './game.js'
import { TAU, alpha, clamp, circle, glow, line, polar, toward } from './util.js'
import { looksRandom as rnd } from './sim.js'

export const FONT = '"Barlow Condensed", Impact, Haettenschweiler, "Avenir Next Condensed", "Arial Black", Roboto, sans-serif'
const bits = [] // sparks and chunks
const shapes = []
let stop = 0, slow = 0, slowScale = 1

const add = (kind, x, y, color, size, time, more) => {
  const s = { kind, x, y, color, size, time: Math.max(time, 0.01), age: 0, vx: 0, vy: 0, ...more }
  shapes.push(s)
  if (shapes.length > 260) shapes.splice(shapes.findIndex(o => !o.kind.startsWith('warn')), 1)
  return s
}

function label(ctx, words, x, y, size, color) {
  ctx.font = `italic 900 ${Math.round(size)}px ${FONT}`
  ctx.strokeStyle = '#0a0b12d0'
  ctx.lineWidth = Math.max(3, size * 0.1)
  ctx.strokeText(words, x, y + size * 0.04)
  ctx.fillStyle = color
  ctx.fillText(words, x, y)
}

export const Fx = {
  shakePower: 0,
  reset() { bits.length = shapes.length = 0; stop = slow = Fx.shakePower = 0 },
  /** 4 = shot, 12 = heavy hit, 30 = huge */
  shake(power) { Fx.shakePower = Math.max(Fx.shakePower, power * Game.save.shake) },
  /** Freeze for a blink. 0.03 = hit, 0.1 = heavy. */
  hitstop(seconds) { stop = Math.max(stop, seconds) },
  slowmo(seconds, scale = 0.3) { slow = seconds; slowScale = scale },
  /** Game speed now; called once per frame with real seconds. */
  timeScale(real) {
    Fx.shakePower = toward(Fx.shakePower, 0, real * (18 + Fx.shakePower * 4))
    stop -= real
    slow -= real
    return stop > 0 ? 0.05 : slow > 0 ? slowScale : 1
  },

  /** Sparks. o: speed 400, dir (rad, up), spread (rad each side, all), size 6, life 0.5, g 900, chunk (solid pieces, no light) */
  burst(x, y, color, n = 12, o = {}) {
    const { speed = 400, dir = -Math.PI / 2, spread = Math.PI, size = 6, life = 0.5, g = 900, chunk = false } = o
    if (Game.quality === 0) n = Math.ceil(n / 2)
    for (let i = 0; i < n; i++) {
      const v = polar(dir + rnd(-spread, spread), speed * rnd(0.3, 1))
      bits.push({ x, y, vx: v.x, vy: v.y, g, color, size: size * rnd(0.4, 1), life: life * rnd(0.6, 1), age: 0, chunk, rot: rnd(TAU), spin: rnd(-9, 9) })
    }
    if (bits.length > 420) bits.splice(0, bits.length - 420)
  },
  /** Flying pieces of stone, wood, ... */
  chunks(x, y, color, n = 10, speed = 420, size = 14) { Fx.burst(x, y, color, n, { speed, size, life: 0.9, g: 1500, chunk: true }) },
  /** Soft puffs that grow and fade. */
  smoke(x, y, color = '#cccccc', n = 6, size = 26, speed = 120, a = 0.35) {
    for (let i = 0; i < n; i++) { const v = polar(rnd(TAU), rnd(0.2, 1) * speed); add('puff', x, y, color, size * rnd(0.6, 1.2), rnd(0.4, 0.8), { vx: v.x, vy: v.y, a }) }
  },
  ring(x, y, r, color = '#ffffff', time = 0.35) { return add('ring', x, y, color, r, time) },
  flash(x, y, r, color = '#fff0c0', time = 0.12) { return add('flash', x, y, color, r, time) },
  /** Pop-up word ("POW", "PARRY"). */
  text(x, y, words, color = '#ffffff', size = 40) { return add('text', x, y, color, size, 0.7, { vy: -90, words }) },
  /** Damage number. Quick hits on the same part add up in one number that grows. True = a new number. */
  damage(target, x, y, dmg, part, own = false) {
    let s = shapes.find(o => o.target === target && o.part === part && o.age < 0.3), fresh = !s
    if (fresh) s = add('text', x + rnd(-14, 14), y - 24, '', 0, 0.8, { vy: -120, target, part, sum: 0 })
    const crit = part === 'head' || part === 'weak', limb = part === 'arm' || part === 'leg' || part === 'tail'
    s.sum += dmg
    s.age = 0
    s.words = String(Math.max(1, Math.round(s.sum)))
    s.color = own ? '#ff5a5f' : crit ? '#ffd23f' : limb ? '#aeb6c8' : '#ffffff'
    s.size = Math.min((crit ? 44 : limb ? 24 : 32) + s.sum * 0.12, 76)
    s.tag = part === 'head' ? 'HEADSHOT' : part === 'weak' ? 'WEAK SPOT' : own && part === 'leg' ? 'LEG HIT' : ''
    return fresh
  },
  /** Shining line that fades (hitscan, lightning uses many). */
  line(x, y, x2, y2, color = '#ffffff', width = 6, time = 0.15) { return add('line', x, y, color, width, time, { x2, y2 }) },
  /** Attack warnings: fill up during `time`, then are gone. They hurt nobody. */
  warnCircle(x, y, r, time, color = '#ff4030') { return add('warnCircle', x, y, color, r, time) },
  warnLine(x, y, x2, y2, width, time, color = '#ff4030') { return add('warnLine', x, y, color, width, time, { x2, y2 }) },
  clearWarnings() { for (const s of shapes) if (s.kind.startsWith('warn')) s.age = s.time },

  step(dt) {
    let n = 0
    for (const b of bits) {
      if ((b.age += dt) >= b.life) continue
      const drag = Math.exp(-(b.chunk ? 0.8 : 3) * dt)
      b.vx *= drag
      b.vy = b.vy * drag + b.g * dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.rot += b.spin * dt
      bits[n++] = b
    }
    bits.length = n
    n = 0
    for (const s of shapes) {
      if ((s.age += dt) >= s.time) continue
      s.x += s.vx * dt
      s.y += s.vy * dt
      const d = Math.exp(-3 * dt)
      s.vx *= d
      s.vy *= d
      shapes[n++] = s
    }
    shapes.length = n
  },

  drawWarnings(ctx) {
    for (const s of shapes) {
      const t = s.age / s.time, blink = 0.7 + 0.3 * Math.sin(s.age * 30)
      if (s.kind === 'warnCircle') {
        circle(ctx, s.x, s.y, s.size, alpha(s.color, 0.12))
        circle(ctx, s.x, s.y, s.size * t, alpha(s.color, 0.26))
        ctx.strokeStyle = alpha(s.color, 0.85 * blink)
        ctx.lineWidth = 4
        ctx.beginPath(); ctx.arc(s.x, s.y, s.size, 0, TAU); ctx.stroke()
      } else if (s.kind === 'warnLine') {
        const d = Math.hypot(s.x2 - s.x, s.y2 - s.y) || 1, nx = -(s.y2 - s.y) / d * s.size / 2, ny = (s.x2 - s.x) / d * s.size / 2
        ctx.lineCap = 'butt'
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x2, s.y2)
        ctx.strokeStyle = alpha(s.color, 0.14); ctx.lineWidth = s.size; ctx.stroke()
        ctx.strokeStyle = alpha(s.color, 0.28); ctx.lineWidth = s.size * t; ctx.stroke()
        ctx.beginPath(); ctx.moveTo(s.x + nx, s.y + ny); ctx.lineTo(s.x2 + nx, s.y2 + ny); ctx.moveTo(s.x - nx, s.y - ny); ctx.lineTo(s.x2 - nx, s.y2 - ny)
        ctx.strokeStyle = alpha(s.color, 0.85 * blink); ctx.lineWidth = 3; ctx.stroke()
      }
    }
  },

  draw(ctx) {
    for (const s of shapes) if (s.kind === 'puff') {
      const t = s.age / s.time
      circle(ctx, s.x, s.y, s.size * (0.5 + t), alpha(s.color, s.a * (1 - t)))
    }
    for (const b of bits) if (b.chunk) {
      const r = b.size * Math.min(1, (1 - b.age / b.life) * 3)
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot)
      ctx.fillStyle = b.color; ctx.fillRect(-r / 2, -r / 2, r, r * 0.8)
      ctx.restore()
    }
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    for (const b of bits) if (!b.chunk) {
      const k = 1 - b.age / b.life
      ctx.strokeStyle = b.color
      ctx.lineWidth = Math.max(0.5, b.size * k)
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.03, b.y - b.vy * 0.03 + 0.1); ctx.stroke()
    }
    for (const s of shapes) {
      const t = s.age / s.time
      if (s.kind === 'ring') {
        ctx.strokeStyle = alpha(s.color, 1 - t)
        ctx.lineWidth = Math.max(1, 16 * (1 - t))
        ctx.beginPath(); ctx.arc(s.x, s.y, s.size * (1 - (1 - t) ** 3), 0, TAU); ctx.stroke()
      } else if (s.kind === 'flash') {
        glow(ctx, s.x, s.y, s.size * (2.2 - t), s.color, 1 - t)
        circle(ctx, s.x, s.y, s.size * 0.6 * (1 - t), s.color)
      } else if (s.kind === 'line') {
        const w = Math.max(0.5, s.size * (1 - t))
        line(ctx, [s.x, s.y, s.x2, s.y2], alpha(s.color, 0.35), w * 3)
        line(ctx, [s.x, s.y, s.x2, s.y2], s.color, w)
      }
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.textAlign = 'center'
    ctx.lineJoin = 'round'
    for (const s of shapes) if (s.kind === 'text') {
      const t = s.age / s.time, k = 1 + 0.6 * Math.max(0, 1 - t * 6)
      ctx.globalAlpha = clamp((1 - t) * 2.5, 0, 1)
      label(ctx, s.words, s.x, s.y, s.size * k, s.color)
      if (s.tag) label(ctx, s.tag, s.x, s.y - s.size * k * 0.82 - 4, 24, '#ffffff')
      ctx.globalAlpha = 1
    }
  },
}
