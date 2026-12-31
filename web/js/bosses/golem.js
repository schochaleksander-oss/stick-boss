// HOT ROCK: floating rocks around a lava core, over a lava lake. Rock is armour, the glowing core takes damage.
// Flying fist, double slam, lava fountains, sweeping beam, meteors; in phase 3 the armour bursts off.
import { Game } from '../core/game.js'
import { Boss as Base } from '../core/boss.js'
import { Level as BaseLevel } from '../core/level.js'
import { Combat } from '../core/combat.js'
import { Shot } from '../core/shot.js'
import { Fx } from '../core/fx.js'
import { Sfx } from '../audio.js'
import { P, TAU, alpha, box, circle, clamp, ease, glow, lerp, line, mix, pick, poly, rnd, toward } from '../core/util.js'

const FLOOR = 880, LAVA = 992, EDGE = '#0c0c14'
const ROCK = '#4a3540', LIT = '#6e5058', HOT = '#ff7a1f', YELLOW = '#ffd24a'

/** Body parts around the core: home place, size, armour factor. `head` must stay first. */
const PARTS = [
  { id: 'head', x: 0, y: -158, rx: 66, ry: 56, mult: 0 },
  { id: 'left', x: -132, y: -62, rx: 68, ry: 52, mult: 0 },
  { id: 'right', x: 132, y: -62, rx: 68, ry: 52, mult: 0 },
  { id: 'hip', x: 0, y: 108, rx: 54, ry: 36, mult: 0.25 },
  { id: 'ribL', x: -82, y: 36, rx: 32, ry: 46, mult: 0.25 },
  { id: 'ribR', x: 82, y: 36, rx: 32, ry: 46, mult: 0.25 },
]

export class Boss extends Base {
  maxHp = 1900
  x = 960; y = 700   // the core
  home = 700         // height it floats at
  drift = 0          // x speed
  slump = false      // core hangs low and open
  rise = 0           // entrance: 0 = rocks in the lava, 1 = whole
  parts = PARTS.map(p => ({ ...p, ox: 0, oy: 0, gone: false }))
  fists = [-1, 1].map(s => ({ s, x: 960 + s * 230, y: 760, out: false, goal: null }))
  geysers = []       // {x, t, warn}
  beamEnd = null     // floor end of the beam
  charge = 0
  falling = []       // rocks that dropped off
  dying = false
  _blink = 2

  aimPoint() { return P(this.x, this.y) }
  shapes() {
    const s = [{ x: this.x, y: this.y, r: this.phase === 3 ? 66 : 56, mult: this.slump ? 1.4 : 1, part: this.slump ? 'weak' : 'body' }]
    for (const p of this.parts) if (!p.gone) s.push({ x: this.x + p.x, y: this.y + p.y, r: Math.min(p.rx, p.ry + 8), mult: p.id === 'head' && this.phase === 3 ? 0.6 : p.mult })
    for (const f of this.fists) s.push({ x: f.x, y: f.y, r: 50, mult: 0 })
    return s
  }

  enter() { this.rise = 0; this.fists.forEach(f => { f.y = 1200 }) }
  *intro() {
    Sfx.play('rumble')
    Fx.shake(10)
    yield* this.over(1.5, t => {
      this.rise = t
      if (Math.random() < 0.2) this.splash(this.x + rnd(-300, 300), 8)
      Fx.shake(4)
    })
    Sfx.play('slam')
    Fx.ring(this.x, this.y, 420, YELLOW, 0.5)
    Fx.burst(this.x, this.y, HOT, 40, { speed: 900, size: 11 })
    this.fists.forEach(f => { f.goal = P(this.x + f.s * 280, this.y - 190) })
    yield 0.3
    Sfx.play('boss_roar', 1, 0.7)
    Fx.shake(20)
    yield 0.6
    for (const f of this.fists) f.goal = P(this.x + f.s * 45, this.y + 20) // knocks its knuckles
    yield 0.2
    Sfx.play('slam', 0.8, 1.4)
    Fx.burst(this.x, this.y + 20, YELLOW, 20, { speed: 600 })
    yield 0.2
    for (const f of this.fists) f.goal = null
  }
  splash(x, n) {
    Fx.burst(x, LAVA, pick([HOT, YELLOW, '#ff4a10']), n, { speed: 750, spread: 0.5, size: 12, life: 0.8, g: 1500 })
  }

  update(dt) {
    if (!this.dead) {
      this.x = clamp(this.x + this.drift * dt, 420, 1500)
      this.y = toward(this.y, this.home + (this.slump ? 90 : 0) + Math.sin(this.age * 2) * 12, 320 * dt)
      // drift over the arena after the player, slowly
      if (this.fighting && !this.slump && !this.beamEnd && !this.invulnerable) this.x = toward(this.x, clamp(this.targetPos(true).x, 520, 1400), (this.phase === 3 ? 130 : 60) * dt)
    }
    const low = (1 - ease.out(this.rise)) * 520
    this.parts.forEach((p, i) => {
      p.ox = Math.sin(this.age * 1.7 + i * 2.1) * 5
      p.oy = Math.sin(this.age * 2.3 + i * 1.3) * 6 + low * (1 + i % 3 * 0.35)
    })
    const k = 1 - Math.exp(-10 * dt)
    for (const f of this.fists) if (!f.out) {
      const g = f.goal || P(this.x + f.s * 222, this.y + 60 + (this.slump ? 80 : 0) + Math.sin(this.age * 2.4 + f.s) * 18 + low)
      f.x += (g.x - f.x) * k
      f.y += (g.y - f.y) * k
      if (this.slump) f.y = Math.min(f.y, FLOOR - 40)
    }
    for (const r of this.falling) {
      r.vy += 1800 * dt
      r.x += r.vx * dt
      r.y += r.vy * dt
      r.a += r.spin * dt
      if (r.floor && r.y > r.floor) { r.y = r.floor; r.vy = r.vx = r.spin = 0 }
    }
    this.falling = this.falling.filter(r => r.y < 1300)
    for (const g of this.geysers) {
      g.t += dt
      if (g.t < g.warn) continue
      if (!g.on) { g.on = true; Sfx.play('splash', 0.8, 0.6); Fx.shake(7); this.splash(g.x, 26) }
      Combat.hitLine(g.x, 1100, g.x, 470, 92, 10, 900, 'enemy', P(g.x, 1200))
      if (Math.random() < dt * 30) this.splash(g.x + rnd(-30, 30), 2)
    }
    this.geysers = this.geysers.filter(g => g.t < g.warn + 0.55)
    this._blink -= dt
    if (this._blink < -0.13) this._blink = rnd(1.5, 4)
    if (!this.hidden && !this.dying && Math.random() < dt * 14) Fx.burst(this.x + rnd(-60, 60), this.y + rnd(-20, 80), HOT, 1, { speed: 90, spread: 0.6, size: 7, g: -260 })
  }

  *attack() {
    const picks = ['fist', 'slam', 'fountains']
    if (this.phase >= 2) picks.push('beam', 'beam', 'fountains')
    if (this.phase === 3) picks.push('meteors', 'meteors', 'barrage')
    let next = pick(picks.filter(p => p !== this._last))
    if (this.phase === 3 && !this._rained) next = 'meteors'
    this._last = next
    yield* this[next]()
    yield [1.1, 0.85, 0.55][this.phase - 1]
  }

  /** One fist flies at the player and comes back. */
  *fist(f = pick(this.fists), aim = 0.6) {
    const t = this.targetPos()
    const from = P(this.x + f.s * 290, this.y - 90)
    f.goal = from
    const d = Math.hypot(t.x - from.x, t.y - from.y) || 1
    const to = P(clamp(from.x + (t.x - from.x) / d * (d + 160), 150, 1770), Math.min(FLOOR - 40, from.y + (t.y - from.y) / d * (d + 160)))
    Fx.warnLine(from.x, from.y, to.x, to.y, 110, aim)
    Sfx.play('charge', 0.8, 0.6)
    yield aim
    f.out = true
    Sfx.play('missile', 1, 0.7)
    const hit = () => {
      Combat.hitCircle(f.x, f.y, 58, 14, 1100, 'enemy', P(this.x, this.y))
      Fx.burst(f.x, f.y, HOT, 3, { speed: 200, size: 11, g: -100 })
    }
    const go = Math.hypot(to.x - from.x, to.y - from.y) / (1150 + this.phase * 150)
    yield* this.over(go, k => { f.x = lerp(from.x, to.x, k); f.y = lerp(from.y, to.y, k); hit() })
    Fx.shake(12)
    Sfx.play('slam', 0.8)
    Fx.chunks(f.x, f.y, ROCK, 10, 500)
    yield 0.3
    Sfx.play('whoosh', 0.7, 0.7)
    yield* this.over(0.45, k => { f.x = lerp(to.x, this.x + f.s * 222, k); f.y = lerp(to.y, this.y + 60, k) }, ease.io)
    f.out = false
    f.goal = null
  }
  /** Phase 3: fists take turns. */
  *barrage() {
    for (let i = 0; i < 4; i++) {
      this.also(this.fist(this.fists[i % 2], 0.45))
      yield 0.5
    }
    yield 1
  }

  /** Both fists up, then down on the platforms: waves along the floor. Afterwards the core hangs open. */
  *slam() {
    const t = this.targetPos().x
    const spots = [clamp(t, 450, 1470), clamp(t > 960 ? t - 440 : t + 440, 450, 1470)].sort((a, b) => a - b)
    this.fists.forEach((f, i) => {
      f.goal = P(spots[i], 390)
      Fx.warnCircle(spots[i], FLOOR - 30, 115, 0.8)
    })
    Sfx.play('warn')
    yield 0.8
    this.fists.forEach((f, i) => { f.goal = P(spots[i], FLOOR - 45) })
    yield 0.12
    for (const x of spots) {
      Combat.hitCircle(x, FLOOR - 30, 118, 17, 1200, 'enemy')
      Fx.ring(x, FLOOR, 250, YELLOW, 0.4)
      Fx.chunks(x, FLOOR - 10, ROCK, 10, 700)
      Fx.burst(x, FLOOR, HOT, 14, { speed: 800, spread: 1.3, size: 9 })
      for (const d of [-1, 1]) Shot.spawn(x + d * 70, FLOOR - 22, d * (480 + this.phase * 90), 0, {
        dmg: 10, knock: 600, r: 20, life: 0.75, walls: false, turn: false, reflect: false, art: drawWave,
      })
    }
    Sfx.play('slam')
    Fx.shake(24)
    yield 0.35
    this.slump = true // tired: the core is low and takes more
    yield [1.5, 1.2, 0.8][this.phase - 1]
    this.slump = false
    for (const f of this.fists) f.goal = null
    yield 0.3
  }

  /** Lava shoots up where the columns are marked, first of all under the player. */
  *fountains() {
    this.charge = 1
    Sfx.play('warn')
    const rounds = this.phase
    for (let r = 0; r < rounds; r++) {
      const xs = [this.targetPos().x]
      for (let n = 0; n < 20 && xs.length < 2 + this.phase; n++) {
        const x = rnd(240, 1680)
        if (xs.every(o => Math.abs(o - x) > 240)) xs.push(x)
      }
      for (const x of xs) {
        this.geysers.push({ x, t: 0, warn: 0.95 })
        Fx.warnLine(x, 1060, x, 480, 92, 0.95)
      }
      yield 0.75
    }
    yield 0.6
    this.charge = 0
  }

  /** A beam from the core sweeps along the floor. Jump over its end, or block. */
  *beam() {
    const dir = this.targetPos().x > this.x ? 1 : -1
    const from = clamp(this.x - dir * 520, 200, 1720), to = clamp(this.x + dir * 640, 200, 1720)
    this.charge = 1
    Fx.warnLine(this.x, this.y, from, FLOOR, 56, 0.8)
    Fx.warnLine(from, FLOOR - 16, to, FLOOR - 16, 30, 0.8)
    Sfx.play('laser_charge')
    yield 0.8
    Sfx.play('laser_beam')
    this.beamEnd = P(from, FLOOR)
    let cool = 0
    yield* this.over(Math.abs(to - from) / (460 + this.phase * 60), k => {
      const x = lerp(from, to, k)
      this.beamEnd = P(x, FLOOR)
      Combat.hitLine(this.x, this.y, x, FLOOR - 8, 30, 13, 700, 'enemy', P(x - dir * 80, FLOOR))
      Fx.burst(x, FLOOR, pick([HOT, YELLOW]), 1, { speed: 420, spread: 1, size: 9 })
      Fx.shake(3)
      if ((cool -= Game.dt) < 0) { cool = 0.12; Fx.smoke(x, FLOOR - 6, '#3a2028', 1, 26, 70) }
    })
    this.beamEnd = null
    this.charge = 0
    yield 0.3
  }

  /** Burning rocks from the sky. The circles show where. */
  *meteors() {
    this._rained = true
    this.charge = 1
    for (const f of this.fists) f.goal = P(this.x + f.s * 250, this.y - 260)
    Sfx.play('roar_big', 0.8, 0.8)
    yield 0.3
    for (let i = 0; i < 9; i++) {
      const x = i % 3 === 0 ? clamp(this.targetPos().x + rnd(-50, 50), 180, 1740) : rnd(200, 1720)
      const time = 0.85, from = x + rnd(-260, 260)
      Fx.warnCircle(x, FLOOR - 20, 85, time)
      Shot.spawn(from, -80, (x - from) / time, (FLOOR - 20 + 80) / time, {
        dmg: 13, knock: 800, r: 26, life: time, explode: 95, walls: false, turn: false, reflect: false, color: HOT,
        art: (ctx, s) => { glow(ctx, 0, 0, 90, HOT, 0.9); rock(ctx, 0, 0, 28, 28, i, s.age * 6, 0, 1) },
      })
      yield 0.22
    }
    yield 0.7
    this.charge = 0
    for (const f of this.fists) f.goal = null
  }

  interrupt() {
    this.slump = false
    this.charge = 0
    this.beamEnd = null
    this.geysers = []
    for (const f of this.fists) { f.out = false; f.goal = null }
  }
  drop(x, y, rx, ry, seed, floor = 0) {
    this.falling.push({ x, y, rx, ry, seed, floor, a: 0, vx: rnd(-420, 420), vy: rnd(-800, -300), spin: rnd(-5, 5) })
  }
  *phaseIn(phase) {
    this.charge = 1
    for (const f of this.fists) f.goal = P(this.x + f.s * 300, this.y - 200)
    Sfx.play('boss_roar', 1, phase === 3 ? 0.9 : 0.65)
    Fx.shake(24)
    Fx.ring(this.x, this.y, 560, HOT, 0.6)
    Fx.text(this.x, this.y - 270, phase === 2 ? 'THE GROUND MOVES' : 'MELTDOWN!', YELLOW, 64)
    yield* this.over(0.7, () => { this.flash = Math.random() * 0.6; Fx.shake(8) })
    if (phase === 2) {
      Game.world.level.restless = true
      for (let i = 0; i < 6; i++) this.splash(150 + i * 320, 18)
    } else {
      for (const p of this.parts) if (p.id !== 'head') {
        p.gone = true
        this.drop(this.x + p.x, this.y + p.y, p.rx, p.ry, p.x)
      }
      this.home = 690
      this._rained = false
      Combat.explode(this.x, this.y, 220, 0, 'player', HOT)
      Fx.chunks(this.x, this.y, ROCK, 30, 900, 28)
    }
    yield 0.8
    this.charge = 0
    for (const f of this.fists) f.goal = null
  }

  *death() {
    this.dying = true
    this.charge = 1
    Game.world.level.restless = false
    const loose = this.parts.filter(p => !p.gone && p.id !== 'head')
    for (let i = 0; i < 7; i++) {
      const p = loose.pop()
      if (p) { p.gone = true; this.drop(this.x + p.x, this.y + p.y, p.rx, p.ry, p.x) }
      else if (this.fists.length) { const f = this.fists.pop(); this.drop(f.x, f.y, 46, 42, f.s) }
      this.x += i % 2 ? 18 : -18
      Combat.explode(this.x + rnd(-80, 80), this.y + rnd(-80, 80), 70, 0, 'player', HOT)
      yield 0.2
    }
    yield 0.2
    Combat.explode(this.x, this.y, 260, 0, 'player', YELLOW)
    Fx.burst(this.x, this.y, YELLOW, 50, { speed: 1300, size: 14, life: 1 })
    this.parts[0].gone = true
    this.head = { x: this.x, y: this.y - 158, vy: -500 }
    yield* this.over(1, () => {
      const h = this.head
      h.vy += 1900 * Game.dt
      h.y += h.vy * Game.dt
      if (h.y > FLOOR - 52) { h.y = FLOOR - 52; if (h.vy > 300) { Sfx.play('slam', 0.6); Fx.shake(10) } h.vy *= -0.35 }
    })
    Fx.text(this.head.x, this.head.y - 100, '...ow.', '#ffffff', 46)
    Sfx.play('boing', 1, 0.7)
    yield 0.9
  }

  draw(ctx) {
    const x = this.x, y = this.y
    for (const r of this.falling) rock(ctx, r.x, r.y, r.rx, r.ry, r.seed, r.a, 0, 0.4)
    for (const g of this.geysers) if (g.on) drawGeyser(ctx, g.x, this.age, Math.min(1, (g.t - g.warn) * 9, (g.warn + 0.55 - g.t) * 5))
    if (this.head) { // what is left of it
      this.drawHead(ctx, this.head.x, this.head.y)
      return
    }
    const hot = 0.5 + 0.5 * Math.sin(this.age * (this.phase === 3 ? 11 : 4)), r = (this.phase === 3 ? 66 : 54) + hot * 4
    glow(ctx, x, y, 230 + this.charge * 90, HOT, 0.55 + this.charge * 0.3)
    // strands of lava hold the rocks
    for (const p of this.parts) if (!p.gone) strand(ctx, x, y, x + p.x + p.ox, y + p.y + p.oy, this.age + p.x)
    for (const f of this.fists) if (!f.out) strand(ctx, x + f.s * 100, y - 40, f.x, f.y, this.age + f.s)
    for (const p of this.parts) if (!p.gone && p.id !== 'head') rock(ctx, x + p.x + p.ox, y + p.y + p.oy, p.rx, p.ry, p.x + p.y, 0, this.flash * 0.25, p.mult ? 1 : 0.45)
    // the core: the thing to hit
    circle(ctx, x, y, r + 6, EDGE)
    circle(ctx, x, y, r, mix('#ff5a10', '#ffffff', this.flash * 0.35))
    circle(ctx, x, y, r * 0.72, mix('#ffab28', '#ffffff', this.flash * 0.35))
    circle(ctx, x, y, r * (0.4 + hot * 0.08), mix('#fff0a0', '#ffffff', this.flash * 0.5))
    for (let i = 0; i < 3; i++) {
      const a = this.age * (1.2 + i * 0.4) + i * 2.1
      line(ctx, [x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, x + Math.cos(a + 0.5) * r * 0.55, y + Math.sin(a + 0.5) * r * 0.55, x + Math.cos(a + 0.9) * r * 0.82, y + Math.sin(a + 0.9) * r * 0.82], '#fff6c0', 5)
    }
    glow(ctx, x, y, r * 1.7, YELLOW, 0.5 + this.flash * 0.4)
    const h = this.parts[0]
    if (!h.gone) this.drawHead(ctx, x + h.ox, y + h.y + h.oy + (this.slump ? 22 : 0))
    for (const f of this.fists) this.drawFist(ctx, f)
    if (this.beamEnd) {
      const e = this.beamEnd, w = 30 + 8 * Math.sin(this.age * 40)
      ctx.globalCompositeOperation = 'lighter'
      line(ctx, [x, y, e.x, e.y - 6], '#ff4a1070', w * 1.9)
      line(ctx, [x, y, e.x, e.y - 6], HOT, w)
      line(ctx, [x, y, e.x, e.y - 6], '#fff2c0', w * 0.4)
      ctx.globalCompositeOperation = 'source-over'
      glow(ctx, e.x, e.y, 130, YELLOW)
      glow(ctx, x, y, 140, '#fff0a0')
    }
  }
  drawHead(ctx, x, y) {
    const t = this.targetPos(true), dx = clamp((t.x - x) / 250, -1, 1), dy = clamp((t.y - y) / 300, -1, 1)
    const dead = !!this.head, mad = this.phase === 3 && !dead, open = this.charge || mad
    rock(ctx, x, y, 66, 56, 3, 0, this.flash * 0.25, mad ? 1 : 0.3)
    const mx = x + dx * 7, my = y + 27
    if (open && !dead) {
      poly(ctx, [mx - 34, my - 8, mx - 16, my - 2, mx, my - 10, mx + 17, my - 2, mx + 34, my - 9, mx + 22, my + 16, mx, my + 22, mx - 24, my + 15], HOT, EDGE, 4)
      glow(ctx, mx, my + 6, 55, YELLOW, 0.8)
      for (const s of [-1, 1]) poly(ctx, [mx + s * 22, my - 4, mx + s * 8, my - 5, mx + s * 15, my + 8], LIT, EDGE, 2)
    } else line(ctx, dead ? [mx - 16, my + 6, mx - 5, my + 2, mx + 5, my + 8, mx + 16, my + 3] : [mx - 28, my + 9, mx - 15, my - 1, mx + 3, my + 3, mx + 17, my - 2, mx + 29, my + 10], EDGE, 6)
    for (const s of [-1, 1]) {
      const ex = x + dx * 9 + s * 25, ey = y - 3 + dy * 3
      circle(ctx, ex, ey, 14, EDGE)
      if (this._blink < 0) line(ctx, [ex - 11, ey + 2, ex + 11, ey + 2], HOT, 4)
      else {
        if (!dead) glow(ctx, ex, ey, 34, HOT)
        circle(ctx, ex, ey, 10, dead ? '#e8e0d8' : YELLOW)
        circle(ctx, ex + dx * 4, ey + dy * 4, dead ? 3 : 4.5, EDGE)
      }
      const tilt = dead ? -8 : 6 + this.phase * 3 // heavy brows
      poly(ctx, [ex + s * 22, ey - 24 - tilt * 0.5, ex - s * 20, ey - 24 + tilt, ex - s * 18, ey - 9 + tilt, ex + s * 20, ey - 11 - tilt * 0.4], LIT, EDGE, 4)
    }
    if (mad) for (const s of [-1, 0, 1]) poly(ctx, [x + s * 30 - 14, y - 46, x + s * 30 + 14, y - 46, x + s * 36 + Math.sin(this.age * 13 + s) * 6, y - 88 - 12 * (s === 0)], HOT)
  }
  drawFist(ctx, f) {
    glow(ctx, f.x, f.y, f.out ? 120 : 80, HOT, f.out ? 0.9 : 0.45)
    rock(ctx, f.x, f.y, 56, 50, f.s * 5, 0, this.flash * 0.25, f.out ? 1 : 0.35)
    for (let i = -1; i < 2; i++) line(ctx, [f.x + i * 24 - 8, f.y + 34, f.x + i * 24 + 6, f.y + 28, f.x + i * 24 + 6, f.y + 6], EDGE, 5) // knuckles
  }
}

/** A jagged floating stone with a lit top and glowing cracks. */
function rock(ctx, x, y, rx, ry, seed, angle = 0, flash = 0, heat = 0.4) {
  const pts = [], top = [], n = 10
  for (let i = 0; i < n; i++) {
    const a = angle + i * TAU / n, k = 0.9 + Math.abs(Math.sin(seed * 3.1 + i * 2.7)) * 0.22
    pts.push(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k)
    top.push(x - rx * 0.08 + Math.cos(a) * rx * k * 0.68, y - ry * 0.2 + Math.sin(a) * ry * k * 0.6)
  }
  poly(ctx, pts, mix(ROCK, '#ffffff', flash), EDGE, 6)
  poly(ctx, top, mix(LIT, '#ffffff', flash))
  const c = Math.cos(angle), s = Math.sin(angle), at = (u, v) => [x + (u * c - v * s) * rx, y + (u * s + v * c) * ry]
  const crack = [...at(-0.75, 0.3), ...at(-0.3, 0.55), ...at(0.05, 0.32), ...at(0.35, 0.68), ...at(0.7, 0.45)]
  line(ctx, crack, alpha(HOT, heat), 6)
  if (heat > 0.6) line(ctx, crack, YELLOW, 2.5)
}
function strand(ctx, ax, ay, bx, by, t) {
  const mx = (ax + bx) / 2 + Math.sin(t * 5) * 14, my = (ay + by) / 2 + Math.cos(t * 4) * 14
  line(ctx, [ax, ay, mx, my, bx, by], '#ff5a1080', 11)
  line(ctx, [ax, ay, mx, my, bx, by], '#ffc040', 4)
}
function drawWave(ctx, s) {
  const d = Math.sign(s.vx), h = 40 + 9 * Math.sin(s.age * 40)
  glow(ctx, 0, 0, 80, HOT, 0.8)
  poly(ctx, [-52 * d, 22, -10 * d, 22 - h * 0.6, 20 * d, 22 - h, 28 * d, 22], HOT)
  poly(ctx, [-26 * d, 22, 2 * d, 22 - h * 0.35, 18 * d, 22 - h * 0.6, 21 * d, 22], YELLOW)
}
function drawGeyser(ctx, x, t, k) {
  const top = 1080 - 600 * k
  for (const [w, c] of [[52, '#e8340c'], [34, HOT], [15, '#ffe27a']]) {
    const pts = []
    for (let i = 0; i <= 7; i++) pts.push(x - w * k + Math.sin(t * 25 + i * 2) * 7, lerp(1100, top, i / 7))
    for (let i = 7; i >= 0; i--) pts.push(x + w * k + Math.sin(t * 25 + i * 2 + 2) * 7, lerp(1100, top, i / 7))
    poly(ctx, pts, c)
  }
  circle(ctx, x, top, 42 * k, HOT)
  circle(ctx, x, top, 22 * k, '#ffe27a')
  glow(ctx, x, top, 130, HOT, k)
  glow(ctx, x, 900, 150, HOT, k * 0.6)
}

/** Stone islands over a lava lake inside a volcano. Lava burns and throws you back up. */
export class Level extends BaseLevel {
  skyTop = '#170a1c'
  skyBottom = '#6e2418'
  solidColor = '#2c1d28'
  accent = '#c4705a'
  ambient = 'embers'
  spawns = [P(520, FLOOR), P(640, FLOOR), P(1280, FLOOR), P(1400, FLOOR)]
  dropX = [440, 1480]
  restless = false
  _move = 0
  movers = []

  build() {
    const stone = { art: drawStone }
    this.addSolid(400, FLOOR, 1120, 260, stone)
    const left = this.addSolid(110, FLOOR, 180, 260, stone), right = this.addSolid(1630, FLOOR, 180, 260, stone)
    const a = this.addLedge(330, 690, 280, 24, stone), b = this.addLedge(1310, 690, 280, 24, stone)
    this.addLedge(810, 520, 300, 24, stone)
    this.addSolid(10, 380, 70, 760, stone)
    this.addSolid(1840, 380, 70, 760, stone)
    // {solid, rest height, swing, when in the cycle}
    this.movers = [[left, 120, 0], [right, 120, Math.PI], [a, -90, Math.PI], [b, -90, 0]].map(([s, swing, at]) => ({ s, y: s.y, swing, at }))
  }
  update(dt) {
    // phase 2 on: side islands dip into the lava and the side ledges ride up and down
    this._move = toward(this._move, this.restless ? 1 : 0, dt * 0.5)
    for (const m of this.movers) {
      const w = Math.max(0, Math.sin(this.time * 0.9 + m.at))
      m.s.y = m.y + w * m.swing * this._move * (m.swing > 0 ? 1.3 : 1)
    }
    for (const f of this.world.players()) if (f.y > LAVA + 8) {
      // blocking does not help here
      f.blocking = false
      f.takeHit(14, rnd(-80, 80), -1500, f.x, f.y + 50)
      f.y = LAVA
      f.vy = -1450
      f.stun(0.3)
      Sfx.play('hiss')
      Fx.burst(f.x, LAVA, YELLOW, 18, { speed: 700, spread: 0.8, size: 11 })
      Fx.smoke(f.x, LAVA, '#5a3a3a', 6, 30, 160)
    }
    for (const c of this.world.crates) if (c.b.y > LAVA + 30) c.takeHit(999, 0, 0)
    for (const p of this.world.pickups) if (p.y > LAVA + 20) p.gone = true
  }
  paintBack(ctx) {
    glow(ctx, 960, 1100, 1300, '#ff5a14', 0.55)
    for (const [c, base, w, off] of [['#3a1626', 760, 560, -60], ['#2a101f', 900, 440, 210]]) {
      for (let i = -1; i < 7; i++) {
        const x = i * w * 0.82 + off, top = base - 250 - (i * i * 83 % 190)
        poly(ctx, [x - w / 2, 1300, x - w / 2, base, x - 50, top, x - 14, top + 26, x + 20, top - 6, x + 52, top + 4, x + w / 2, base, x + w / 2, 1300], c)
        if ((i + 7) % 3 === 0) {
          glow(ctx, x, top, 130, '#ff7a20', 0.6)
          line(ctx, [x, top + 16, x - 16, top + 90, x + 12, top + 160, x - 8, top + 300], '#c8401870', 9)
        }
      }
    }
    for (let i = 0; i < 24; i++) { // rock teeth above
      const x = i * 119 - 420, h = 40 + i * 71 % 110
      poly(ctx, [x - 70, -200, x + 70, -200, x + 16, h * 0.4, x + 4, h, x - 22, h * 0.3], '#12070f')
    }
  }
  drawBack(ctx, time) {
    for (const [x, o] of [[250, 0], [1700, 2]]) { // lava falls
      for (const [w, c] of [[30, '#9a2a10a0'], [14, '#e8601ab0']]) line(ctx, [x + Math.sin(time * 2 + o) * 4, 60, x - Math.sin(time * 2.6 + o) * 6, 500, x, 1050], c, w)
      for (let i = 0; i < 5; i++) circle(ctx, x + Math.sin(i * 5) * 7, 60 + (time * 420 + i * 200 + o * 90) % 960, 9, '#ffb04090')
      glow(ctx, x, 1000, 150, HOT, 0.6)
    }
    for (let i = 0; i < 6; i++) { // little stones that float
      const x = 180 + i * 330 + Math.sin(time * 0.4 + i) * 30, y = 300 + (i * 137 % 330) + Math.sin(time * 0.9 + i * 2) * 26, s = 16 + i * 7 % 18
      poly(ctx, [x - s, y - 4, x - s * 0.3, y - s * 0.7, x + s, y - 2, x + s * 0.2, y + s], '#2a1020')
    }
  }
  drawFront(ctx, time) {
    const wave = (y, amp, speed, color) => {
      const pts = [-400, 1300]
      for (let x = -400; x <= 2320; x += 64) pts.push(x, y + Math.sin(x * 0.016 + time * speed) * amp + Math.sin(x * 0.041 - time * speed * 1.7) * amp * 0.5)
      pts.push(2320, 1300)
      poly(ctx, pts, color)
    }
    wave(LAVA - 4, 9, 2, '#d8380c')
    line(ctx, [-400, LAVA + 4, 2320, LAVA + 4], '#ffb02850', 8)
    wave(LAVA + 24, 8, -1.5, '#ff6a10')
    wave(LAVA + 58, 10, 1.1, '#ff9a20')
    for (let i = 0; i < 9; i++) { // bubbles
      const t = (time * (0.5 + i % 3 * 0.2) + i * 0.37) % 1, x = i * 263 % 2100 - 90
      circle(ctx, x, LAVA + 36 - t * 14, 6 + t * 16, alpha('#ffd050', 1 - t))
    }
    for (let i = 0; i < 8; i++) glow(ctx, i * 290 - 60, LAVA + 20, 150, '#ff7a1a', 0.3 + 0.1 * Math.sin(time * 2 + i))
  }
}

function drawStone(ctx, s) {
  const { x, y, w, h } = s
  if (h > 100) { // a pillar standing in the lava
    const t = Math.min(30, w * 0.1)
    poly(ctx, [x, y, x + w, y, x + w - t * 0.3, y + 60, x + w - t, y + h, x + t, y + h, x + t * 0.3, y + 60], s.color, EDGE, 5)
    ctx.fillStyle = '#00000030'
    ctx.fillRect(x + t, y + 70, w - t * 2, h - 70)
  } else { // a slab that floats
    const pts = [x, y, x + w, y, x + w - 14, y + h]
    for (let i = 5; i > 0; i--) pts.push(x + w * i / 6, y + h + (i % 2 ? 22 : 4))
    pts.push(x + 14, y + h)
    glow(ctx, x + w / 2, y + h + 18, w * 0.42, HOT, 0.5)
    poly(ctx, pts, s.color, EDGE, 5)
  }
  box(ctx, x, y, w, 9, 3, s.accent)
  ctx.fillStyle = '#ffffff18'
  ctx.fillRect(x + 4, y + 10, w - 8, 8)
  for (let i = 0; i < w / 190 && w > 100; i++) {
    const cx = x + 40 + i * 190, cy = y + (h > 100 ? 40 : 10)
    line(ctx, [cx, cy, cx + 18, cy + 12, cx + 6, cy + (h > 100 ? 34 : 14), cx + 24, cy + (h > 100 ? 52 : 20)], '#ff6a1a90', 4)
  }
}
