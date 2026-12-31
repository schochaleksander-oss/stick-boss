// KING NOODLE: a huge snake with a crown in a jungle temple. Lives in the holes, lunges, spits, slaps with his tail;
// phase 2 adds poison puddles and chains of dives, phase 3 bites pillars down and zigzags through everything.
import { Game } from '../core/game.js'
import { Boss as Base } from '../core/boss.js'
import { Level as BaseLevel } from '../core/level.js'
import { Combat } from '../core/combat.js'
import { Shot } from '../core/shot.js'
import { Fx } from '../core/fx.js'
import { Sfx } from '../audio.js'
import { P, TAU, alpha, box, circle, clamp, dist, ease, glow, line, mix, norm, pick, poly, polar, rnd, toward, wrap } from '../core/util.js'

const FLOOR = 860, HOLES = [520, 960, 1400], WALLY = 560, N = 22, GAP = 34
const EDGE = '#0c0c14', VENOM = '#b6ff3a'
const radius = i => 40 - Math.max(0, i - 9) * 2.3
const seen = p => p.y < FLOOR && p.x > 120 && p.x < 1800

export class Boss extends Base {
  maxHp = 2000
  x = 960; y = FLOOR + 400
  trail = []; segs = []
  face = -1; ang = -Math.PI / 2
  mouth = 0; open = 0      // wanted / shown
  dazed = false; biting = false; heading = false // heading = head turns along its way
  tail = null              // {x, a, bend, grow}
  puddles = []
  popped = 0               // segments blown off in the death show
  crown = 0                // 0 = on the head, > 0 = height above it
  _hiss = 1

  enter() { this.place(960, FLOOR + 100, 0, -1); this.crown = 900 }

  /** Head at x, y; the body lies straight behind it, against dx, dy. */
  place(x, y, dx, dy) {
    this.x = x; this.y = y
    this.trail = []
    for (let d = 0; d <= N * GAP + 60; d += 12) this.trail.push(P(x - dx * d, y - dy * d))
    this.ang = Math.atan2(dy, dx)
    this._shape()
  }
  _shape() {
    const t = this.trail
    if (dist(t[0], this) >= 6) t.unshift(P(this.x, this.y))
    const out = [P(this.x, this.y)]
    let a = out[0], done = 0, next = GAP, j = 0
    for (; j < t.length && out.length < N; j++) {
      const b = t[j], d = dist(a, b)
      while (done + d >= next && out.length < N) {
        const k = (next - done) / (d || 1)
        out.push(P(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k))
        next += GAP
      }
      done += d
      a = b
    }
    t.length = Math.min(t.length, j + 8)
    while (out.length < N) out.push(P(a.x, a.y))
    // a slow wave through the body; it is not part of the way
    for (let i = 1; i < N; i++) {
      const p = out[i], q = out[i - 1], n = norm(q.y - p.y, p.x - q.x), w = Math.sin(this.age * 3.2 - i * 0.55) * 9 * Math.min(1, i / 5)
      p.x += n.x * w; p.y += n.y * w
    }
    this.segs = out
  }

  get up() { return seen(this) }
  aimPoint() { return P(clamp(this.x, 200, 1720), clamp(this.y, 250, FLOOR - 40)) }
  shapes() {
    const out = []
    if (seen(this)) out.push({ x: this.x, y: this.y, r: 56, mult: 1.5, part: 'head', contact: this.biting ? 20 : 0 })
    for (let i = 2; i < N - this.popped; i += 2) if (seen(this.segs[i])) out.push({ x: this.segs[i].x, y: this.segs[i].y, r: radius(i) })
    for (const p of this.tailPoints()) if (p.r > 20 && seen(p)) out.push({ x: p.x, y: p.y, r: p.r, mult: 0.7, part: 'tail' })
    return out
  }
  tailPoints() {
    const t = this.tail, out = []
    if (!t) return out
    let x = t.x, y = FLOOR + 30
    for (let i = 0; i < 16; i++) {
      // the first pieces leave the hole upright, the rest lie along the wanted angle
      const k = Math.min(1, i / 4)
      const a = -Math.PI / 2 + wrap(t.a + Math.PI / 2) * k + Math.sin(this.age * 7 - i * 0.6) * t.bend * k
      x += Math.cos(a) * 32 * t.grow; y += Math.sin(a) * 32 * t.grow
      out.push({ x, y: k < 1 ? y : Math.min(y, FLOOR - 24), r: 36 - i * 1.6 })
    }
    return out
  }

  update(dt) {
    const ox = this.trail[0].x, oy = this.trail[0].y
    this._shape()
    this.open = toward(this.open, this.mouth, dt * 7)
    const t = this.targetPos(true)
    if (!this.dead && !this.heading) this.face = t.x < this.x ? -1 : 1
    let want = this.face > 0 ? clamp(Math.atan2(t.y - this.y, t.x - this.x), -0.35, 0.45) : Math.PI - clamp(Math.atan2(t.y - this.y, this.x - t.x), -0.35, 0.45)
    if (this.heading) want = dist(P(ox, oy), this) > 2 ? Math.atan2(this.y - oy, this.x - ox) : this.ang
    this.ang += wrap(want - this.ang) * Math.min(1, dt * 14)
    if ((this._hiss -= dt) <= 0) this._hiss = rnd(1.4, 3)
    for (const p of this.puddles) {
      p.t -= dt
      if ((p.tick -= dt) <= 0 && p.t > 0.3 && !this.dead) {
        p.tick = 0.5
        Combat.hitLine(p.x - p.r, FLOOR - 4, p.x + p.r, FLOOR - 4, 8, 5, 120, 'enemy', P(p.x, FLOOR + 40))
      }
    }
    this.puddles = this.puddles.filter(p => p.t > 0)
  }

  // ---- moving ----
  /** The head follows a curve from where it is through two control points. */
  *curve(c1, c2, to, seconds, e = ease.lin, each) {
    const a = P(this.x, this.y)
    yield* this.over(seconds, t => {
      const u = 1 - t, f = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
      this.x = f[0] * a.x + f[1] * c1.x + f[2] * c2.x + f[3] * to.x
      this.y = f[0] * a.y + f[1] * c1.y + f[2] * c2.y + f[3] * to.y
      each?.()
    }, e)
  }
  *straight(x, y, speed, each) {
    const to = P(x, y), a = P(this.x, this.y)
    yield* this.curve(a, to, to, dist(a, to) / speed, ease.lin, each)
  }
  /** Into the nearest hole, the whole body after him. */
  *burrow() {
    if (!this.up && this.y > FLOOR + 500) return
    this.heading = true
    const h = HOLES.reduce((a, b) => Math.abs(b - this.x) < Math.abs(a - this.x) ? b : a)
    Sfx.play('whoosh', 0.7, 0.7)
    yield* this.curve(P(this.x, this.y - 200), P(h, FLOOR - 280), P(h, FLOOR + 40), 0.45, ease.in)
    this.dirt(h)
    yield* this.straight(h, FLOOR + N * GAP + 80, 2000)
    this.heading = false
  }
  dirt(x, y = FLOOR, n = 10) {
    Fx.chunks(x, y - 8, '#6d7a52', n, 520)
    Fx.smoke(x, y - 10, '#d9e8c0', 6, 34, 220)
    Fx.shake(8)
  }
  *rumble(x, seconds) {
    Fx.warnCircle(x, FLOOR, 95, seconds)
    Sfx.play('rumble', 0.8)
    for (let t = 0; t < seconds; t += 0.1) {
      Fx.chunks(x + rnd(-60, 60), FLOOR - 6, '#6d7a52', 2, 300, 10)
      Fx.shake(3)
      yield 0.1
    }
  }
  /** Comes up out of a hole and rears. */
  *emerge(hole = pick(HOLES), height = 190, warn = 0.45) {
    if (warn) yield* this.rumble(hole, warn)
    this.place(hole, FLOOR + 60, 0, -1)
    this.heading = true
    this.dirt(hole)
    Sfx.play('hiss', 0.8)
    const side = this.targetPos(true).x < hole ? -1 : 1
    yield* this.curve(P(hole, FLOOR - height), P(hole, FLOOR - height - 160), P(hole + side * 140, FLOOR - height), 0.55, ease.out)
    this.heading = false
  }

  *intro() {
    yield* this.rumble(HOLES[0], 0.25)
    yield* this.rumble(HOLES[2], 0.25)
    yield* this.emerge(960, 300, 0.2)
    // the crown is late
    yield* this.over(0.4, t => { this.crown = 900 * (1 - t) }, ease.in)
    Sfx.play('tink', 1, 0.6)
    Fx.text(this.x, this.y - 150, 'BOW.', '#ffe35a', 54)
    this.mouth = 1
    Sfx.play('boss_roar')
    Fx.shake(16)
    yield 0.45
    this.mouth = 0
    yield* this.move(this.x, FLOOR - 190, 0.25)
  }

  // ---- attacks ----
  *attack() {
    if (!this.up) yield* this.emerge()
    const picks = ['lunge', 'lunge', 'spit', 'tailSlap', 'coil']
    if (this.phase >= 2) picks.push('puddle', 'puddle', 'lunge')
    if (this.phase === 3) picks.push('zigzag', 'zigzag', 'bitePillar', 'bitePillar')
    let next = pick(picks)
    if (next === this.last) next = pick(picks)
    this.last = next
    yield* this[next]()
    yield [0.8, 0.55, 0.35][this.phase - 1]
  }

  /** Out of a hole in a high arc, teeth first, onto the player. Then he lies there a moment. */
  *lunge() {
    for (let i = 0; i < this.phase; i++) {
      yield* this.burrow()
      const tx = clamp(this.targetPos().x, 210, 1710), ty = Math.min(this.targetPos(true).y, FLOOR - 50)
      const far = HOLES.filter(h => Math.abs(h - tx) > 220)
      const h = pick(far.length ? far : HOLES), wait = [0.65, 0.55, 0.45][this.phase - 1]
      Fx.warnCircle(tx, ty, 100, wait + 0.6)
      yield* this.rumble(h, wait)
      this.place(h, FLOOR + 60, 0, -1)
      this.heading = this.biting = true
      this.mouth = 1
      this.dirt(h, FLOOR, 16)
      Sfx.play('boss_roar', 0.6, 1.4)
      yield* this.curve(P(h, 180), P(tx, 170), P(tx, ty), 0.72, ease.in)
      Combat.hitCircle(tx, ty, 100, 22, 900, 'enemy')
      this.biting = this.heading = false
      this.mouth = 0
      this.dirt(tx, Math.min(ty + 50, FLOOR), 8)
      Sfx.play('slam')
      Fx.shake(20)
      Fx.ring(tx, ty, 220, '#d9ffb0')
      this.dazed = true // the free hits
      yield i === this.phase - 1 ? 1.4 : 0.45
      this.dazed = false
    }
    yield* this.move(this.x, FLOOR - 200, 0.3)
  }

  /** Rears back and spits a fan of poison. Block at the right time to send it back. */
  *spit() {
    for (let k = 0; k < (this.phase === 3 ? 2 : 1); k++) {
      this.mouth = 1
      Sfx.play('charge', 0.8, 1.2)
      yield* this.move(this.x - this.face * 60, Math.max(300, this.y - 90), 0.3, ease.out)
      const t = this.targetPos(), a = Math.atan2(t.y - this.y, t.x - this.x), n = this.phase === 1 ? 2 : 3
      for (let i = -n; i <= n; i += 1) Fx.warnLine(this.x, this.y, this.x + Math.cos(a + i * 0.2) * 420, this.y + Math.sin(a + i * 0.2) * 420, 14, 0.45, '#9aff30')
      yield 0.45
      Sfx.play('splash', 0.9, 1.5)
      this.x += this.face * 40
      for (let i = -n; i <= n; i += 1) this.glob(a + i * 0.2 + k * 0.09, 620 + this.phase * 60)
      yield 0.35
      this.mouth = 0
    }
  }
  glob(angle, speed, fields) {
    const v = polar(angle, speed)
    Shot.spawn(this.x + v.x * 0.08, this.y + v.y * 0.08, v.x, v.y, { dmg: 13, knock: 420, r: 15, color: VENOM, turn: true, art: drawGlob, life: 3, onEnd: s => { Fx.burst(s.x, s.y, VENOM, 10, { speed: 260 }); Sfx.play('splash', 0.35, 1.8) }, ...fields })
  }

  /** Lobs poison that stays on the floor. */
  *puddle() {
    this.mouth = 1
    Sfx.play('charge', 0.8, 0.8)
    yield* this.move(this.x, Math.max(320, this.y - 120), 0.35, ease.out)
    const g = 1500, me = this.targetPos().x
    for (let i = 0; i < this.phase + 1; i++) {
      const tx = clamp(i ? rnd(220, 1700) : me, 220, 1700), t = 0.9
      Fx.warnCircle(tx, FLOOR, 90, t, '#8ae020')
      const vx = (tx - this.x) / t, vy = (FLOOR - this.y) / t - g * t / 2
      this.glob(Math.atan2(vy, vx), Math.hypot(vx, vy), {
        gravity: g, r: 24,
        onEnd: s => { Sfx.play('splash'); Fx.burst(s.x, s.y, VENOM, 14, { speed: 380, spread: 1.2 }); if (s.y > FLOOR - 40) this.puddles.push({ x: s.x, r: 90, t: 7, tick: 0.25 }) },
      })
      Sfx.play('splash', 0.5, 1.2)
      yield 0.14
    }
    yield 0.3
    this.mouth = 0
  }

  /** His tail comes up from another hole and slaps the floor, in later phases both ways. */
  *tailSlap() {
    const me = this.targetPos(true).x
    const h = HOLES.reduce((a, b) => Math.abs(b - me) < Math.abs(a - me) ? b : a)
    let side = me < h ? -1 : 1
    yield* this.rumble(h, 0.3)
    this.dirt(h)
    this.tail = { x: h, a: -Math.PI / 2, bend: 0.35, grow: 0 }
    const t = this.tail
    yield* this.over(0.2, k => { t.grow = k })
    for (let i = 0; i < (this.phase >= 2 ? 2 : 1); i++) {
      Fx.warnLine(h, FLOOR - 34, h + side * 500, FLOOR - 34, 76, 0.65)
      Sfx.play('warn')
      const a = t.a, up = -Math.PI / 2 - side * 0.45
      yield* this.over(0.65, k => { t.a = a + wrap(up - a) * ease.out(k) })
      Sfx.play('whoosh', 1, 0.6)
      const flat = side > 0 ? 0 : -Math.PI
      t.bend = 0.05
      yield* this.over(0.13, k => { t.a = up + wrap(flat - up) * ease.in(k) })
      Combat.hitLine(h, FLOOR - 30, h + side * 500, FLOOR - 30, 84, 20, 850, 'enemy', P(h, FLOOR + 60))
      Sfx.play('slam')
      Fx.shake(18)
      for (let d = 100; d <= 500; d += 100) Fx.smoke(h + side * d, FLOOR, '#d9e8c0', 3, 28, 180)
      Shot.spawn(h + side * 500, FLOOR - 22, side * 600, 0, { dmg: 12, knock: 600, r: 22, life: 1.4, turn: false, reflect: false, art: drawWave })
      yield 0.6
      t.bend = 0.35
      side = -side
    }
    yield* this.over(0.25, k => { t.grow = 1 - k })
    this.tail = null
  }

  /** Winds round a ledge and spits down from there. */
  *coil() {
    const ledges = Game.world.level.ledges.filter(l => !l.gone)
    if (!ledges.length) return yield* this.spit()
    const t = this.targetPos(true), l = ledges.reduce((a, b) => dist(P(b.x + b.w / 2, b.y), t) < dist(P(a.x + a.w / 2, a.y), t) ? b : a)
    const cx = l.x + l.w / 2, cy = l.y + 10, rx = l.w / 2 + 40, side = this.x < cx ? -1 : 1
    for (const dy of [-100, 100]) Fx.warnLine(cx - rx, cy + dy, cx + rx, cy + dy, 70, 0.75)
    Sfx.play('hiss')
    const start = P(cx + side * rx, cy)
    this.heading = true
    yield* this.curve(P(this.x, this.y - 180), P(start.x + side * 40, cy - 200), start, 0.75, ease.io)
    this.biting = true
    this.mouth = 0.5
    let w = side > 0 ? 0 : Math.PI
    yield* this.over(1.3, () => { w += Game.dt * side * 9.2; this.x = cx + Math.cos(w) * rx; this.y = cy + Math.sin(w) * 100 })
    yield* this.straight(cx, cy - 110, 800)
    this.biting = this.heading = false
    this.mouth = 1
    Sfx.play('charge', 0.7, 1.4)
    yield 0.5
    const a = Math.atan2(this.targetPos().y - this.y, this.targetPos().x - this.x)
    for (let i = -1; i <= 1; i++) this.glob(a + i * 0.3, 640)
    Sfx.play('splash', 0.9, 1.5)
    yield 0.6 // stays up there
    this.mouth = 0
  }

  /** Bites a pillar in two: the ledge on it comes down in pieces. */
  *bitePillar() {
    const level = Game.world.level, p = level.pillars.find(o => !o.ledge.gone)
    if (!p) return yield* this.zigzag()
    const side = this.x < p.x ? -1 : 1
    Fx.warnCircle(p.x, p.y + 40, 130, 0.8)
    Sfx.play('warn')
    this.mouth = 1
    this.heading = true
    yield* this.curve(P(this.x, this.y - 200), P(p.x + side * 420, p.y - 120), P(p.x + side * 260, p.y + 40), 0.8, ease.io)
    this.biting = true
    Sfx.play('boss_roar', 0.7, 1.2)
    yield* this.straight(p.x - side * 30, p.y + 40, 1500)
    Sfx.play('bite')
    level.breakPillar(p)
    Fx.hitstop(0.1)
    Fx.shake(28)
    Fx.text(p.x, p.y - 40, 'CHOMP', VENOM, 66)
    for (let i = -2; i <= 2; i++) {
      const x = p.x + i * 75
      Fx.warnCircle(x, FLOOR, 46, 0.8)
      Shot.spawn(x, p.y, i * 20, -250, { dmg: 16, knock: 500, r: 26, gravity: 900, turn: false, walls: false, life: 1.2, art: drawStone, onEnd: s => { Fx.chunks(s.x, FLOOR - 10, '#8d9678', 8, 420); Sfx.play('crumble', 0.5) } })
    }
    this.biting = this.heading = false
    this.mouth = 0
    this.dazed = true
    yield 1.1
    this.dazed = false
  }

  /** Crosses the whole temple wall to wall, up and down. The way is shown first. */
  *zigzag() {
    yield* this.burrow()
    const d = pick([-1, 1]), from = d > 0 ? 120 : 1800, pts = [P(from, WALLY)]
    const shift = rnd(-90, 90)
    for (let i = 0; i < 4; i++) pts.push(P(clamp(960 + d * (-600 + i * 400) + shift, 200, 1720), i % 2 ? 360 : FLOOR - 55))
    pts.push(P(1920 - from, WALLY))
    for (let i = 1; i < pts.length; i++) Fx.warnLine(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, 100, 0.9)
    Sfx.play('warn')
    yield 0.9
    this.place(from - d * 60, WALLY, d, 0)
    this.heading = this.biting = true
    this.mouth = 1
    Sfx.play('boss_roar', 0.7, 1.3)
    for (const p of pts) {
      yield* this.straight(p.x, p.y, 1650)
      if (p.y > 700) this.dirt(p.x, FLOOR, 8)
    }
    yield* this.straight(1920 - from + d * N * GAP, WALLY, 1800)
    this.heading = this.biting = false
    this.mouth = 0
    this.y = FLOOR + 900 // gone: the next call comes up from a hole
  }

  interrupt() {
    this.biting = this.dazed = this.heading = false
    this.mouth = 0
    this.tail = null
    this.crown = 0
  }
  *phaseIn(phase) {
    yield* this.burrow()
    yield* this.emerge(960, 330, 0.4)
    this.mouth = 1
    Sfx.play('hiss', 1, 0.7)
    yield* super.phaseIn(phase)
    // sheds his skin
    for (let i = 1; i < N; i += 2) if (seen(this.segs[i])) Fx.chunks(this.segs[i].x, this.segs[i].y, this.color, 6, 560, 16)
    Fx.text(this.x, this.y - 130, phase === 2 ? 'VENOM!' : 'ROYAL RAGE!', '#ffe35a', 56)
    yield 0.4
    this.mouth = 0
  }
  *death() {
    this.puddles = []
    if (!this.up) yield* this.emerge(960, 300, 0)
    this.dazed = true
    this.mouth = 1
    const x = this.x, y = this.y
    for (let i = N - 1; i > 1; i--) {
      const p = this.segs[i]
      this.popped = N - i
      if (seen(p)) {
        Fx.burst(p.x, p.y, this.color, 9, { speed: 500, size: 11 })
        if (i % 3 === 0) Combat.explode(p.x, p.y, 70, 0, 'player', '#6bd13c')
        Sfx.play('pop', 0.6, 0.8 + i * 0.03)
      }
      this.x = x + Math.sin(i * 1.7) * 26
      this.y = y + Math.cos(i * 2.3) * 18
      yield 0.07
    }
    this.popped = N - 1
    Fx.text(this.x, this.y - 100, 'my... crown...', '#ffe35a', 40)
    this.heading = true
    yield* this.move(this.x, FLOOR - 40, 0.45, ease.in)
    Sfx.play('slam')
    Fx.shake(16)
    yield 0.7
    Combat.explode(this.x, this.y, 220, 0, 'player', '#6bd13c')
    Fx.chunks(this.x, this.y - 40, '#ffd23a', 14, 800, 18)
    this.hidden = true
    this.tail = null
    yield 0.8
  }

  // ---- looks ----
  get skin() {
    let c = [this.color, '#9fce2c', '#d8902a'][this.phase - 1]
    return mix(c, '#ffffff', this.flash * 0.8)
  }
  drawBody(ctx, x, y, r, i) {
    const c = this.skin
    circle(ctx, x, y, r + 4, EDGE)
    circle(ctx, x, y, r, i % 3 === 2 ? mix(c, '#14502a', 0.45) : c)
    circle(ctx, x, y + r * 0.35, r * 0.55, mix(c, '#fff3a8', 0.6))
    circle(ctx, x - r * 0.3, y - r * 0.4, r * 0.24, mix(c, '#ffffff', 0.3))
  }
  draw(ctx) {
    for (const p of this.puddles) {
      const r = p.r * Math.min(1, p.t * 2, (7 - p.t) * 5)
      glow(ctx, p.x, FLOOR - 6, r * 1.3, '#80ff20', 0.45)
      ctx.fillStyle = '#6fc41c'
      ctx.beginPath(); ctx.ellipse(p.x, FLOOR - 4, r, 11, 0, 0, TAU); ctx.fill()
      for (let i = 0; i < 3; i++) { const k = (this.age * 1.4 + i * 0.37) % 1; circle(ctx, p.x + (i - 1) * r * 0.55, FLOOR - 8 - k * 26, 7 * (1 - k), VENOM) }
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(120, -600, 1680, 600 + FLOOR + 4)
    ctx.clip()
    for (const [i, p] of this.tailPoints().entries()) this.drawBody(ctx, p.x, p.y, p.r, i)
    for (let i = N - 1 - this.popped; i > 0; i--) if (this.segs[i].y < FLOOR + 50) this.drawBody(ctx, this.segs[i].x, this.segs[i].y, radius(i), i)
    if (this.y < FLOOR + 90) this.drawHead(ctx)
    ctx.restore()
  }
  drawHead(ctx) {
    const c = this.skin, t = this.targetPos(true), open = this.open
    if (this.phase === 3) glow(ctx, this.x, this.y, 180, '#ff5a20', 0.45 + 0.15 * Math.sin(this.age * 9))
    ctx.save()
    ctx.translate(this.x, this.y + (this.heading ? 0 : Math.sin(this.age * 2.4) * 5))
    const flip = Math.cos(this.ang) < 0 ? -1 : 1
    ctx.rotate(this.ang)
    ctx.scale(1.12, 1.12 * flip)
    const jaw = open * 0.55
    // lower jaw
    ctx.save()
    ctx.rotate(jaw)
    if (open > 0.05) poly(ctx, [-20, 8, 66, 8, 40, 30, -10, 34], '#8a1230')
    poly(ctx, [-28, 12, 72, 12, 56, 34, 10, 46, -24, 36], mix(c, '#fff3a8', 0.55), EDGE, 5)
    ctx.restore()
    // tongue
    const flick = this._hiss < 0.45 || open > 0.5 ? Math.abs(Math.sin(this.age * 22)) : 0
    if (flick > 0.05) {
      const l = 70 + flick * 45
      line(ctx, [50, 14 + open * 14, l, 18 + open * 26], '#ff3f6a', 8)
      line(ctx, [l + 24, 8 + open * 26, l, 18 + open * 26, l + 24, 30 + open * 26], '#ff3f6a', 6)
    }
    // skull
    ctx.save()
    ctx.rotate(-jaw * 0.45)
    ctx.beginPath()
    ctx.moveTo(-42, -10)
    ctx.bezierCurveTo(-40, -66, 30, -62, 52, -30)
    ctx.bezierCurveTo(90, -20, 94, 14, 70, 16)
    ctx.lineTo(-30, 22)
    ctx.closePath()
    ctx.fillStyle = c; ctx.fill()
    ctx.strokeStyle = EDGE; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.stroke()
    circle(ctx, 70, -8, 4, EDGE) // nostril
    if (open > 0.15) for (const x of [34, 58]) poly(ctx, [x - 7, 15, x + 7, 15, x + 1, 15 + 28 * open], '#fffbe8', EDGE, 2)
    else line(ctx, [8, 13, 36, 19, 66, 10], EDGE, 4) // smug mouth
    circle(ctx, 16, 2, 9, alpha('#ff7a9a', 0.5)) // cheek
    // eyes
    const a = Math.atan2(t.y - this.y, t.x - this.x) - this.ang
    const look = polar(a * flip, 5)
    const blink = this.age % 3.7 < 0.13
    for (const [x, y, r] of [[-6, -34, 15], [28, -32, 18]]) {
      if (this.phase === 3) glow(ctx, x, y, 40, '#ffd040')
      circle(ctx, x, y, r + 3, EDGE)
      circle(ctx, x, y, r, this.phase === 3 ? '#fff0a0' : '#ffffff')
      if (this.dazed) {
        if (this.dead) { line(ctx, [x - 8, y - 8, x + 8, y + 8], EDGE, 5); line(ctx, [x + 8, y - 8, x - 8, y + 8], EDGE, 5) }
        else { const s = polar(this.age * 12 + x, 6); circle(ctx, x + s.x, y + s.y, 5, EDGE) }
      } else if (blink) box(ctx, x - r, y - r, r * 2, r * 2, r, c)
      else {
        ctx.fillStyle = '#10240c'
        ctx.beginPath(); ctx.ellipse(x + look.x, y + look.y, 4.5, 8.5, 0, 0, TAU); ctx.fill()
        circle(ctx, x + look.x + 2, y + look.y - 3, 2, '#ffffff')
      }
    }
    const angry = [2, 7, 11][this.phase - 1]
    if (!this.dazed) line(ctx, [-22, -56 - 4, 2, -52 + angry], EDGE, 7)
    if (!this.dazed) line(ctx, [14, -52 + angry, 46, -58 - 2], EDGE, 7)
    // the crown, always a bit crooked
    if (!(this.dead && this.popped >= N - 1)) {
      ctx.save()
      ctx.translate(-20, -58 - this.crown)
      ctx.rotate(-0.28 + Math.sin(this.age * 2.1) * 0.05)
      glow(ctx, 0, -14, 55, '#ffd23a', 0.5)
      poly(ctx, [-30, 8, -36, -34, -16, -15, 0, -44, 16, -15, 36, -34, 30, 8], '#ffd23a', EDGE, 4)
      for (const [x, y] of [[-36, -34], [0, -44], [36, -34]]) circle(ctx, x, y, 6, '#fff0a0')
      circle(ctx, 0, -4, 6, '#ff3f5e')
      ctx.restore()
    }
    ctx.restore()
    ctx.restore()
  }
}

function drawGlob(ctx, s) {
  const r = s.r
  glow(ctx, 0, 0, r * 3.2, VENOM, 0.8)
  poly(ctx, [-r * 2.6, 0, 0, -r, 0, r], '#6fc41c')
  circle(ctx, 0, 0, r + 3, EDGE)
  circle(ctx, 0, 0, r, '#8fe028')
  circle(ctx, r * 0.25, -r * 0.25, r * 0.45, '#eaffb0')
}
function drawWave(ctx, s) {
  const d = Math.sign(s.vx), h = 44 + 9 * Math.sin(s.age * 40)
  glow(ctx, 0, 0, 80, '#c0ff60', 0.6)
  poly(ctx, [-56 * d, 22, -8 * d, 22 - h * 0.6, 22 * d, 22 - h, 28 * d, 22], '#b9cf8a', EDGE, 3)
}
function drawStone(ctx, s) {
  const pts = []
  for (let i = 0; i < 6; i++) { const p = polar(s.age * 6 + i * TAU / 6, 27 + (i * 7 % 3) * 4); pts.push(p.x, p.y) }
  poly(ctx, pts, '#8d9678', EDGE, 4)
}
function drawLip(ctx, x) { // stones round the front of a hole, over the snake
  for (let i = -3; i <= 3; i++) {
    const s = 17 + (i * i * 5 + x) % 7
    box(ctx, x + i * 29 - s, FLOOR - 4 + Math.abs(i) * -1.5, s * 2 - 6, 18, 7, i % 2 ? '#5c6e4a' : '#728258', EDGE, 3)
  }
}

function drawPillar(ctx, p) {
  const gone = p.ledge.gone, top = gone ? FLOOR - 60 : p.y
  box(ctx, p.x - 34, top, 68, FLOOR - top, 4, '#55674a', EDGE, 4)
  for (let y = top + 24; y < FLOOR - 10; y += 44) line(ctx, [p.x - 30, y, p.x + 30, y], '#3c4c36', 6)
  if (!gone) box(ctx, p.x - 52, p.y + 8, 104, 22, 6, '#6d8058', EDGE, 4)
}

/** Jungle temple: burrows in the floor and walls, vines, torches, two pillars with ledges he can bite down. */
export class Level extends BaseLevel {
  skyTop = '#0f3b3a'
  skyBottom = '#a8c67a'
  solidColor = '#1f2e26'
  accent = '#9fd06a'
  ambient = 'petals'
  spawns = [P(230, 860), P(320, 860), P(1690, 860), P(1600, 860)]

  build() {
    this.addSolid(60, FLOOR, 1800, 300)
    this.addSolid(40, 200, 80, 700)
    this.addSolid(1800, 200, 80, 700)
    this.pillars = [360, 1560].map(x => ({ x, y: 690, ledge: this.addLedge(x - 150, 680, 300) }))
    // pillars are only pictures on the ledges' layer (no parallax); an empty solid off screen draws them
    this.addSolid(0, 2000, 0, 0, { oneway: true, art: ctx => this.pillars.forEach(p => drawPillar(ctx, p)) })
    this.ledges = [...this.pillars.map(p => p.ledge), this.addLedge(790, 510, 340)]
    this.addCrate(720, FLOOR)
    this.addCrate(1200, FLOOR)
  }
  breakPillar(p) {
    p.ledge.gone = true
    for (let x = -130; x <= 130; x += 52) Fx.chunks(p.x + x, p.y, '#8d9678', 5, 520, 18)
    for (let y = p.y + 30; y < FLOOR; y += 40) Fx.chunks(p.x, y, '#6d7a62', 4, 380, 18)
    Fx.smoke(p.x, p.y + 80, '#d9e8c0', 14, 60, 320)
    Sfx.play('crumble')
  }
  paintBack(ctx) {
    glow(ctx, 960, 300, 760, '#e8ffb0', 0.55)
    circle(ctx, 960, 300, 110, '#f4ffd0')
    for (let layer = 0; layer < 2; layer++) { // far leaves
      const c = mix(this.skyTop, this.skyBottom, 0.5 - layer * 0.22)
      for (let i = 0; i < 34; i++) {
        const x = -420 + i * 85 + layer * 33, y = 640 + layer * 120 - (i * 71 % 190)
        circle(ctx, x, y, 90 + i * 37 % 60, c)
        ctx.fillStyle = c; ctx.fillRect(x - 60, y, 120, 700)
      }
    }
    const stone = mix(this.skyTop, this.skyBottom, 0.2), lit = mix(this.skyTop, this.skyBottom, 0.33)
    for (let s = 0; s < 5; s++) { // the step temple
      ctx.fillStyle = stone; ctx.fillRect(600 + s * 62, 690 - s * 68, 720 - s * 124, 240)
      ctx.fillStyle = lit; ctx.fillRect(590 + s * 62, 690 - s * 68, 740 - s * 124, 10)
    }
    box(ctx, 915, 330, 90, 90, 40, mix(stone, '#000000', 0.35))
    for (const x of [-60, 180, 1740, 1980]) { // old columns with faces
      ctx.fillStyle = stone; ctx.fillRect(x - 48, 240, 96, 660)
      ctx.fillStyle = lit
      ctx.fillRect(x - 62, 220, 124, 34)
      for (let y = 330; y < 800; y += 150) {
        ctx.fillRect(x - 28, y, 18, 14); ctx.fillRect(x + 10, y, 18, 14); ctx.fillRect(x - 22, y + 36, 44, 8)
      }
    }
    for (let i = -5; i < 30; i++) circle(ctx, i * 85, -150 + (i * 53 % 90), 120, mix(this.skyTop, '#000000', 0.25))
  }
  drawBack(ctx, time) {
    for (let i = 0; i < 11; i++) { // vines
      const x = -200 + i * 230 + (i * 97 % 60), len = 220 + i * 131 % 230, s = Math.sin(time * 0.9 + i) * 22
      line(ctx, [x, -200, x + s * 0.4, len * 0.45 - 100, x + s, len - 100], '#2c5a36', 9)
      for (let k = 1; k < 5; k++) {
        const y = -200 + (len + 100) * k / 5, lx = x + s * k / 5
        ctx.fillStyle = '#3c7a40'
        ctx.beginPath(); ctx.ellipse(lx + (k % 2 ? 16 : -16), y, 19, 9, k % 2 ? 0.5 : -0.5, 0, TAU); ctx.fill()
      }
    }
    for (const x of [620, 1300]) { // torches
      box(ctx, x - 8, 560, 16, 110, 4, '#3a2c20')
      const f = Math.sin(time * 13 + x) * 6
      glow(ctx, x, 540, 120 + f * 3, '#ffa030', 0.7)
      poly(ctx, [x - 16, 562, x + f, 505 - f, x + 16, 562], '#ffb040')
      circle(ctx, x, 551, 10, '#ffe890')
    }
  }
  paintHole(ctx, x, y, rx, ry) {
    ctx.fillStyle = '#0a0f0a'
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill()
  }
  drawFront(ctx, time) {
    for (const h of HOLES) { this.paintHole(ctx, h, FLOOR + 14, 92, 9); drawLip(ctx, h) }
    for (const x of [118, 1802]) { // wall burrows
      this.paintHole(ctx, x + (x < 960 ? -20 : 20), WALLY, 26, 66)
      for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * Math.PI, d = x < 960 ? 1 : -1; circle(ctx, x - d * 18 + Math.cos(a) * 26 * d, WALLY + Math.sin(a) * 74, 13, i % 2 ? '#5c6e4a' : '#728258') }
    }
    for (let i = 0; i < 9; i++) { // grass at the very front
      const x = -300 + i * 310, s = Math.sin(time * 1.4 + i) * 8
      poly(ctx, [x - 60, 1100, x - 70 + s, 990, x - 20, 1060, x + s, 955, x + 24, 1060, x + 80 + s, 985, x + 60, 1100], '#0e241a')
    }
  }
}
