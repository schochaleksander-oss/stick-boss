// Menu drawings: the eight boss signs (SVG) and the living title backdrop (canvas).
import { Rig } from '../core/rig.js'
import { Weapons } from '../weapons.js'
import { P, TAU, rnd, pick } from '../core/util.js'

const INK = '#0c0c14'
// Each sign: shapes filled with the boss colour (class "c") and a thick dark edge.
const SIGNS = {
  brute: '<path class="c" d="M70 8c14-4 24 8 18 20L66 50l-12-12z"/><circle class="c" cx="38" cy="22" r="11"/><path class="l" d="M38 34v24l-12 20M38 58l14 20M38 40l-18 12M38 40l18 4 8-6"/>',
  snake: '<path class="s" d="M10 68c20 14 38-4 30-16s2-24 18-18 24 0 20-14"/><circle class="c" cx="77" cy="20" r="13"/><circle class="k" cx="80" cy="17" r="3"/><path class="l" d="M88 26l8 6m-8-6l3 10"/>',
  spider: '<path class="l" d="M38 38L18 22 6 40M36 48L14 46 8 70M38 56L22 64l-2 16M62 38l20-16 12 18M64 48l22-2 6 24M62 56l16 8 2 16"/><circle class="c" cx="50" cy="50" r="19"/><circle class="k" cx="43" cy="55" r="4"/><circle class="k" cx="57" cy="55" r="4"/>',
  yeti: '<path class="c" d="M30 24C16 22 10 12 12 4c8 8 16 8 26 10M70 24c14-2 20-12 18-20-8 8-16 8-26 10"/><path class="c" d="M50 12c24 0 34 18 32 38l6 12-12-2-4 16-10-8-12 12-12-12-10 8-4-16-12 2 6-12c-2-20 8-38 32-38z"/><path class="l" d="M32 36l12 6m24-6l-12 6M38 58h24"/>',
  golem: '<path class="c" d="M34 6h32l6 24H28zM12 34h76l-10 30H22zM6 40l-4 28 16 6 6-28zM94 40l4 28-16 6-6-28zM30 66h16l-4 18H26zM54 66h16l4 18H58z"/><path class="k" d="M37 16h9v6h-9zm17 0h9v6h-9z"/><path class="l" d="M40 40l10 10-6 10"/>',
  gunship: '<path class="l" d="M10 14h80M50 14v14"/><path class="c" d="M28 28h34c18 0 30 14 30 28H38L22 46 6 48l2-20 10 10h10z"/><path class="k" d="M62 34c10 0 18 6 20 14H62z"/><path class="l" d="M42 56v12m30-12v12M30 70h56"/>',
  eye: '<path class="c" d="M4 40C24 8 76 8 96 40 76 72 24 72 4 40z"/><circle class="w" cx="50" cy="40" r="18"/><circle class="k" cx="50" cy="40" r="9"/><path class="s" d="M50 58v26"/>',
  god: '<ellipse class="l" cx="50" cy="10" rx="20" ry="6"/><path class="c" d="M34 36l-4-18 11 9 9-12 9 12 11-9-4 18z"/><circle class="c" cx="50" cy="46" r="10"/><path class="l" d="M50 57v14l-12 13M50 71l12 13M50 62L22 48M50 62l28-14"/>',
}
export const sign = id => `<svg class="sign" viewBox="0 0 100 86" aria-hidden="true">${SIGNS[id] || ''}</svg>`

export const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0110 0v3h1.5v11h-13V10zm2.500 0h5V7a2.500 2.500 0 00-5 0z"/></svg>'

/** Stick men brawling under falling weapons. */
export class Backdrop {
  constructor(canvas) {
    this.c = canvas
    this.x = canvas.getContext('2d')
    this.t = 0
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const man = (color, k, at, face, weapon) => {
      const r = new Rig()
      Object.assign(r, { color, k, weapon, aim: P(face, 0) })
      return { r, at, face, hit: rnd(1, 2), y: 0, vy: 0 }
    }
    this.men = [man('#e8483f', 2.6, 0.84, -1, 'sword'), man('#ffb52e', 1.6, 0.16, 1, 'pistol'), man('#3fa9ff', 0.9, 0.29, 1, ''), man('#4fe07a', 0.9, 0.7, -1, '')]
    this.drops = []
    this.next = 0
  }

  frame(dt) {
    const c = this.c, x = this.x, cw = c.clientWidth, ch = c.clientHeight
    if (!cw || !ch) return
    // A world 600 high, as wide as the screen's shape. The canvas stays small.
    const H = 600, W = H * cw / ch, h = Math.min(Math.round(ch * Math.min(devicePixelRatio || 1, 2)), 720), w = Math.round(h * cw / ch)
    const fresh = c.width !== w || c.height !== h
    if (fresh) { c.width = w; c.height = h }
    if (this.still && this.t > 1 && !fresh) return
    const floor = H * 0.74, steps = this.still && this.t < 1 ? 240 : Math.max(1, Math.round(dt * 120))
    for (let i = 0; i < steps; i++) this.step(1 / 120, W, floor)
    x.setTransform(h / H, 0, 0, h / H, 0, 0)
    x.clearRect(0, 0, W, H)
    const sky = x.createRadialGradient(W * 0.5, floor, 0, W * 0.5, floor, W * 0.6)
    sky.addColorStop(0, '#ff7a3d66'); sky.addColorStop(0.5, '#a8406a2e'); sky.addColorStop(1, '#a8406a00')
    x.fillStyle = sky
    x.fillRect(0, 0, W, H)
    x.fillStyle = '#161a2b'
    x.beginPath(); x.moveTo(0, H)
    for (let i = 0; i <= 12; i++) x.lineTo(W * i / 12, floor - 90 - 55 * Math.sin(i * 2.3))
    x.lineTo(W, H); x.fill()
    const ground = x.createLinearGradient(0, floor, 0, H)
    ground.addColorStop(0, '#232a42'); ground.addColorStop(1, '#0d101c')
    x.fillStyle = ground
    x.fillRect(0, floor, W, H - floor)
    x.fillStyle = '#ffb06a'
    x.fillRect(0, floor, W, 2)
    for (const d of this.drops) {
      x.strokeStyle = '#ffffff55'; x.lineWidth = 2
      x.beginPath(); x.moveTo(d.x, d.y); x.lineTo(d.x, d.y - 34); x.stroke()
      x.fillStyle = '#c9d2e0'; x.strokeStyle = INK; x.lineWidth = 4
      x.beginPath(); x.arc(d.x, d.y - 46, 20, Math.PI, TAU); x.closePath(); x.fill(); x.stroke()
      Weapons.draw(x, d.id, d.x, d.y, d.a, 1.2)
    }
    for (const m of this.men) m.r.draw(x)
  }

  step(dt, W, floor) {
    this.t += dt
    if ((this.next -= dt) <= 0) {
      this.next = rnd(0.9, 1.8)
      this.drops.push({ id: pick(Object.keys(Weapons.DATA)), x: rnd(W * 0.05, W * 0.95), y: -40, a: rnd(-0.4, 0.4) })
    }
    for (const d of this.drops) d.y += 90 * dt
    this.drops = this.drops.filter(d => d.y < floor - 14)
    for (const m of this.men) {
      const r = m.r, big = r.k > 1.2
      if ((m.hit -= dt) <= 0) {
        m.hit = rnd(0.7, 2)
        if (r.weapon === 'sword') r.swing(0.3)
        else if (r.weapon) r.recoil(0.8)
        else if (Math.random() < 0.5) r.punch(P(m.face, 0), 0.18)
        else m.vy = -420
      }
      m.vy += 1500 * dt
      m.y = Math.min(0, m.y + m.vy * dt)
      if (m.y === 0) m.vy = 0
      const sway = Math.sin(this.t * (big ? 0.9 : 1.7) + m.at * 9)
      r.grounded = m.y === 0
      r.vy = m.vy
      r.vx = Math.cos(this.t * 1.7 + m.at * 9) * (big ? 25 : 110)
      r.step(dt, W * m.at + sway * (big ? 14 : 55), floor + m.y)
    }
  }
}
