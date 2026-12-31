// Keyboard, mouse, touch and pads. Devices owns the raw state, Input is one player's view of it.
import { Game } from './game.js'
import { Weapons } from '../weapons.js'
import { P, TAU, alpha, circle, dist, norm, pick, rnd, wrap } from './util.js'

const TOUCH = { r: 62, dead: 0.28 }
export const Devices = {
  last: 'kb',
  keys: new Set(),
  mouse: P(0, 0), buttons: 0,
  /** screen size in CSS px and map from page to screen (the page may be turned); set by main.js */
  screen: { w: 1, h: 1 },
  toScreen: (x, y) => P(x, y),
  /** camera of the last frame: world = (screen - o) / s */
  cam: { s: 1, ox: 0, oy: 0 },
  touches: new Map(), // id -> {role, x0, y0, x, y, t}
  _start: [],

  /** Middle and size of each touch button (CSS px, landscape). */
  layout() {
    const { w, h } = this.screen, u = Math.min(1.25, Math.max(0.8, h / 390)), side = Math.max(18, (w - h * 2) / 2)
    return {
      u,
      move: { x: side + 92 * u, y: h - 88 * u, r: TOUCH.r * u },
      aim: { x: w - side - 92 * u, y: h - 88 * u, r: TOUCH.r * u },
      jump: { x: w - side - 212 * u, y: h - 60 * u, r: 36 * u },
      block: { x: w - side - 190 * u, y: h - 150 * u, r: 30 * u },
      throw: { x: w - side - 92 * u, y: h - 196 * u, r: 26 * u },
    }
  },

  listen(el) {
    addEventListener('keydown', e => {
      if (e.repeat) return
      this.last = 'kb'
      this.keys.add(e.code)
      if ((e.code === 'Escape' || e.code === 'KeyP') && Game.arena) Game.pause(!Game.paused)
      if (Game.arena && !Game.paused && /^(Arrow|Space)/.test(e.code)) e.preventDefault()
    })
    addEventListener('keyup', e => this.keys.delete(e.code))
    addEventListener('blur', () => { this.keys.clear(); this.touches.clear(); this.buttons = 0 })
    el.addEventListener('contextmenu', e => e.preventDefault())
    const move = e => {
      const p = this.toScreen(e.clientX, e.clientY)
      if (e.pointerType === 'touch') {
        const t = this.touches.get(e.pointerId)
        if (t) { t.x = p.x; t.y = p.y }
      } else { this.mouse = p; this.buttons = e.buttons }
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerdown', e => {
      e.preventDefault()
      const p = this.toScreen(e.clientX, e.clientY)
      if (e.pointerType !== 'touch') { this.last = 'kb'; return move(e) }
      this.last = 'touch'
      el.setPointerCapture?.(e.pointerId)
      const l = this.layout()
      let role = p.x < this.screen.w * 0.45 ? 'move' : 'aim'
      for (const b of ['jump', 'block', 'throw']) if (dist(p, l[b]) < l[b].r * 1.35) role = b
      // sticks start where the thumb lands, but not too near the edge
      this.touches.set(e.pointerId, { role, x0: p.x, y0: p.y, x: p.x, y: p.y, t: performance.now() })
    })
    const up = e => {
      if (e.pointerType !== 'touch') { this.buttons = e.buttons ?? 0; return }
      const t = this.touches.get(e.pointerId)
      this.touches.delete(e.pointerId)
      if (t?.role === 'aim' && performance.now() - t.t < 220 && dist(P(t.x0, t.y0), t) < 14) this.tap = performance.now()
    }
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
  },
  tap: -1e9,
  touch(role) { for (const t of this.touches.values()) if (t.role === role) return t; return null },
  /** Stick as a vector up to length 1. */
  stick(role) {
    const t = this.touch(role)
    if (!t) return P(0, 0)
    const r = this.layout().move.r, dx = t.x - t.x0, dy = t.y - t.y0, l = Math.hypot(dx, dy)
    if (l > r * 1.25) { t.x0 = t.x - dx / l * r * 1.25; t.y0 = t.y - dy / l * r * 1.25 } // the stick follows the thumb
    return l > r ? P(dx / l, dy / l) : P(dx / r, dy / r)
  },
  pad(i) { return (typeof navigator !== 'undefined' && navigator.getGamepads?.()[i]) || null },
  /** Once per frame: pads switch the solo player over, and pause. */
  frame() {
    for (let i = 0; i < 4; i++) {
      const p = this.pad(i)
      if (!p) continue
      if (p.buttons.some(b => b.pressed) || Math.abs(p.axes[0]) > 0.5) this.last = 'pad' + i
      const s = !!p.buttons[9]?.pressed
      if (s && !this._start[i] && Game.arena) Game.pause(!Game.paused)
      this._start[i] = s
    }
  },

  /** Touch controls on top of the picture (CSS px). */
  draw(ctx) {
    const l = this.layout()
    for (const role of ['move', 'aim']) {
      const t = this.touch(role), b = l[role], x = t ? t.x0 : b.x, y = t ? t.y0 : b.y, s = this.stick(role)
      ctx.lineWidth = 1.5
      ctx.strokeStyle = alpha('#ffffff', t ? 0.55 : 0.28)
      ctx.beginPath(); ctx.arc(x, y, b.r, 0, TAU); ctx.stroke()
      circle(ctx, x, y, b.r, alpha('#0b0d16', t ? 0.4 : 0.28))
      circle(ctx, x + s.x * b.r, y + s.y * b.r, b.r * 0.45, alpha(role === 'aim' ? '#ff4655' : '#ffffff', t ? 0.85 : 0.45))
    }
    const f = Game.arena?.fighters.find(o => o.index === Game.me || o.input.device === 'solo' || o.input.device === 'touch')
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const [role, name] of [['jump', 'JUMP'], ['block', 'SHIELD'], ['throw', 'THROW']]) {
      const b = l[role], on = !!this.touch(role), dim = role === 'throw' ? !f?.weapon : role === 'block' && !!f && f.guard < 1 && !f.blocking
      circle(ctx, b.x, b.y, b.r, alpha(on ? '#ffffff' : '#0b0d16', on ? 0.8 : 0.5))
      ctx.strokeStyle = alpha('#ffffff', dim ? 0.15 : 0.5)
      ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.stroke()
      if (role === 'block' && f && f.guard < 1) { // fills up while the shield comes back
        ctx.strokeStyle = f.blocking ? '#a6dcff' : '#ff4655'
        ctx.lineWidth = 4
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, -TAU / 4, -TAU / 4 + TAU * Math.max(0, f.guard)); ctx.stroke()
      }
      ctx.fillStyle = alpha(on ? '#0b0d16' : '#ffffff', dim ? 0.25 : 0.9)
      ctx.font = `800 ${Math.round(14 * l.u)}px "Barlow Condensed", system-ui, sans-serif`
      ctx.fillText(name, b.x, b.y)
    }
    ctx.textBaseline = 'alphabetic'
  },
}

/** Buttons as one number, aim as 1024 directions: what online play sends. */
const BITS = { down: 4, jump: 8, attack: 16, block: 32, throwing: 64 }
export class Input {
  move = 0
  aim = P(1, 0)
  down = false
  jump = false; jumpPressed = false
  attack = false; attackPressed = false
  block = false
  throwPressed = false
  throwing = false
  _throw = false; _think = 0; _strafe = 1

  constructor(device) { this.device = device }

  poll(f, dt) {
    const wasJump = this.jump, wasAttack = this.attack
    const dev = this.device === 'solo' ? Devices.last : this.device
    let thr = false
    if (dev === 'bot') this._bot(f, dt)
    else if (dev === 'net') thr = this.throwing
    else if (dev === 'kb') thr = this._keys(f)
    else if (dev === 'touch') thr = this._touch(f)
    else thr = this._pad(+dev[3])
    this.jumpPressed = dev === 'net' ? !!this._newJump : this.jump && !wasJump
    this.attackPressed = dev === 'net' ? !!this._newAttack : this.attack && !wasAttack
    this._newJump = this._newAttack = false
    this.throwPressed = thr && !this._throw
    this._throw = this.throwing = thr
  }
  pack() {
    let b = this.move + 1
    for (const k in BITS) if (this[k]) b |= BITS[k]
    return [b, Math.round(Math.atan2(this.aim.y, this.aim.x) / TAU * 1024) & 1023]
  }
  unpack([b, a]) {
    const was = this._net || 0
    this._net = b
    this.move = (b & 3) - 1
    for (const k in BITS) this[k] = !!(b & BITS[k])
    this.aim = P(Math.cos(a / 1024 * TAU), Math.sin(a / 1024 * TAU))
    this._newJump = !!(b & ~was & BITS.jump)
    this._newAttack = !!(b & ~was & BITS.attack)
  }

  _keys(f) {
    const k = Devices.keys, on = (...c) => c.some(x => k.has(x)), c = Devices.cam, p = f.center()
    this.move = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft')
    this.down = on('KeyS', 'ArrowDown')
    this.jump = on('Space', 'KeyW', 'ArrowUp')
    this.attack = !!(Devices.buttons & 1)
    this.block = !!(Devices.buttons & 2) || on('ShiftLeft', 'ShiftRight')
    const dx = (Devices.mouse.x - c.ox) / c.s - p.x, dy = (Devices.mouse.y - c.oy) / c.s - p.y
    if (Math.hypot(dx, dy) > 4) this.aim = norm(dx, dy)
    return on('KeyF', 'KeyQ')
  }

  _pad(i) {
    const p = Devices.pad(i)
    if (!p) { this.move = 0; this.down = this.jump = this.attack = this.block = false; return false }
    const b = n => !!p.buttons[n]?.pressed || (p.buttons[n]?.value ?? 0) > 0.4, [lx = 0, ly = 0, rx = 0, ry = 0] = p.axes
    this.move = b(14) ? -1 : b(15) ? 1 : Math.abs(lx) > 0.35 ? Math.sign(lx) : 0
    this.down = ly > 0.6 || b(13)
    this.jump = b(0) || b(4)
    this.attack = b(2) || b(7) || b(5)
    this.block = b(1) || b(6)
    if (Math.hypot(rx, ry) > 0.35) this.aim = norm(rx, ry)
    else if (Math.hypot(lx, ly) > 0.35) this.aim = norm(lx, ly)
    return b(3)
  }

  _touch(f) {
    const m = Devices.stick('move'), a = Devices.stick('aim'), al = Math.hypot(a.x, a.y)
    this.move = Math.abs(m.x) > TOUCH.dead ? Math.sign(m.x) : 0
    this.down = m.y > 0.65
    this.jump = !!Devices.touch('jump') || m.y < -0.7
    this.block = !!Devices.touch('block')
    const tap = performance.now() - Devices.tap < 90
    this.attack = al > 0.45 || tap
    if (al > 0.2) this.aim = this._assist(f, norm(a.x, a.y))
    else if (tap || this.block) this.aim = this._nearest(f, this.block) || this.aim
    else if (this.move && !Devices.touch('aim')) this.aim = P(this.move, 0)
    return !!Devices.touch('throw')
  }
  /** Direction to the nearest enemy (or enemy shot, when blocking). */
  _nearest(f, shots) {
    const c = f.center(), w = Game.world
    let best = null, d = 1e9
    if (shots) for (const s of w.shots) if (s.team === 'enemy' && dist(s, c) < Math.min(d, 380)) { best = s; d = dist(s, c) }
    if (!best) for (const e of w.enemies) { const p = e.aimPoint(); if (dist(p, c) < d) { best = p; d = dist(p, c) } }
    return best && norm(best.x - c.x, best.y - c.y)
  }
  /** Thumbs are not exact: snap to an enemy within about 11 degrees. */
  _assist(f, a) {
    const c = f.center()
    let best = 0.2, out = a
    for (const e of Game.world.enemies) {
      const p = e.aimPoint(), d = Math.abs(wrap(Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(a.y, a.x)))
      if (d < best) { best = d; out = norm(p.x - c.x, p.y - c.y) }
    }
    return out
  }

  /** Simple but decent player for the automatic fight test. */
  _bot(f, dt) {
    const w = Game.world, c = f.center()
    let foe = null, spot = null
    for (const e of w.enemies) { const p = e.aimPoint(); if (!foe || dist(p, c) < dist(spot, c)) { foe = e; spot = p } }
    this.block = false
    if (!foe) { this.move = 0; this.attack = false; return }
    if ((this._think -= dt) <= 0) {
      this._think = rnd(0.25, 0.7)
      this._strafe = pick([-1, 1])
      this.jump = Math.random() < 0.55
    } else if (this.jump && !f.floor && f.vy > 0 && Math.random() < dt * 4) this.jump = false
    this.aim = norm(spot.x - c.x, spot.y - c.y)
    const melee = !f.weapon || Weapons.DATA[f.weapon].kind === 'melee'
    let goal = spot.x + (melee ? 0 : Math.sign(c.x - spot.x) * 420)
    if (!f.weapon) { const p = w.pickups.find(o => o.ammo > 0 && Math.abs(o.x - c.x) < 700); if (p) goal = p.x }
    const gap = goal - c.x
    this.move = Math.abs(gap) > 50 ? Math.sign(gap) : this._strafe
    if (f.floor && w.groundY(f.x + this.move * 60, f.y - 20, 500) === null) this.move *= -1 // never walk off an edge
    this.attack = !melee || dist(c, spot) < 260
    for (const s of w.shots) if (s.team === 'enemy' && dist(s, c) < 170) {
      this.aim = norm(s.x - c.x, s.y - c.y)
      this.block = true
      break
    }
  }
}
