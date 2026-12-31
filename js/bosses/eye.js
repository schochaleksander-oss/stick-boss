// SIR LASER: a giant gentleman eye with monocle, hat and moustache in a dark observatory. Sweeping beams,
// bouncing bolts, little eye drones; later beam grids, blinks and shield plates; at the end red, rays from the
// ceiling (hide under the floating mirrors) and a turning cross. Comes down to "admire you" after every attack.
import { Game } from '../core/game.js'
import { Boss as Base } from '../core/boss.js'
import { Level as BaseLevel } from '../core/level.js'
import { Minion } from '../core/minion.js'
import { Combat } from '../core/combat.js'
import { Shot } from '../core/shot.js'
import { Fx } from '../core/fx.js'
import { Sfx } from '../audio.js'
import { P, TAU, alpha, box, circle, clamp, ease, glow, line, mix, norm, pick, poly, rnd, toward } from '../core/util.js'

const FLOOR = 860, LOW = 742, R = 108, EDGE = '#0c0c14', GOLD = '#ffcf5a', PINK = '#ff3f8e'

export class Boss extends Base {
  maxHp = 2000
  w = 200; h = 200
  lid = 1          // 0 open .. 1 shut (armour)
  lidGoal = 1
  beams = []       // {x, y, x2, y2, w, color}: drawn; the attack does the damage
  dazed = false
  red = 0          // iris 0 pink .. 1 red
  alphaK = 1       // blink teleport fade
  spin = 0
  look = P(960, 800)

  get bob() { return this.dead || this.dazed ? 0 : Math.sin(this.age * 2.3) * 10 }
  aimPoint() { return P(this.x, this.y + this.bob) }
  shapes() {
    if (this.alphaK < 0.5) return []
    return [{ x: this.x, y: this.y + this.bob, r: R, mult: this.lid > 0.6 ? 0 : this.dazed ? 1.4 : 1, part: this.dazed ? 'weak' : 'body' }]
  }

  enter() { this.x = 960; this.y = 370 }
  *intro() {
    this.alphaK = 0
    Sfx.play('laser_charge', 1, 0.6)
    yield* this.over(0.7, t => { this.alphaK = t })
    Fx.ring(this.x, this.y, 320, PINK, 0.5)
    yield 0.3
    this.lidGoal = 0
    Sfx.play('boss_roar', 1, 1.3)
    Fx.shake(14)
    Fx.text(this.x, this.y - 205, 'I SAY! AN INTRUDER!', GOLD, 52)
    yield 0.9
  }

  update(dt) {
    this.lid = toward(this.lid, this.lidGoal, dt * 6)
    this.red = toward(this.red, this.phase === 3 ? 1 : 0, dt)
    const t = this.targetPos(true), k = Math.min(1, dt * 7)
    this.look.x += (t.x - this.look.x) * k
    this.look.y += (t.y - this.look.y) * k
    if (this.phase === 3 && !this.dead && Math.random() < dt * 14) Fx.burst(this.x + rnd(-90, 90), this.y + rnd(-90, 90), pick([PINK, '#ff3020']), 2, { speed: 220, size: 7, g: -200 })
  }

  /** A point of the eye's edge towards (x, y). */
  from(x, y) {
    const n = norm(x - this.x, y - this.y - this.bob)
    return P(this.x + n.x * 55, this.y + this.bob + n.y * 55)
  }
  /** One beam from the eye along an angle, up to the first wall or ledge. */
  ray(angle, len = 2200) {
    const x = this.x, y = this.y + this.bob, o = P(x + Math.cos(angle) * 60, y + Math.sin(angle) * 60)
    const e = Game.world.rayEnd(o.x, o.y, x + Math.cos(angle) * len, y + Math.sin(angle) * len, true)
    return { x: o.x, y: o.y, x2: e.x, y2: e.y }
  }
  burnBeam(b, dmg = 26) {
    Combat.hitLine(b.x, b.y, b.x2, b.y2, (b.w ?? 30) * 0.8, dmg, 600, 'enemy')
    if (Math.random() < Game.dt * 30) Fx.burst(b.x2, b.y2, b.color ?? PINK, 2, { speed: 420, size: 7 })
  }

  *fly(x, y, speed = 700) {
    yield* this.move(x, y, clamp(Math.hypot(x - this.x, y - this.y) / speed, 0.25, 1.2))
  }

  drones() { return Game.world.enemies.filter(e => e instanceof Drone && !e.gone) }
  plates() { return Game.world.enemies.filter(e => e instanceof Plate && !e.gone) }

  *attack() {
    if (this._phase !== this.phase) { this._phase = this.phase; this._n = 0 }
    const list = [['sweep', 'bolts', 'drones', 'sweep', 'bolts'], ['grid', 'blink', 'sweep', 'drones', 'bolts'], ['cross', 'ceiling', 'blink', 'grid', 'ceiling', 'sweep']][this.phase - 1]
    let move = list[this._n++ % list.length]
    if (move === 'drones' && this.drones().length >= 3) move = 'bolts'
    this.lidGoal = 0
    yield* this[move]()
    yield* this.rest([2.6, 2.3, 2][this.phase - 1])
  }

  /** Sinks down to stare from close by: the time for fists. */
  *rest(seconds) {
    this.lidGoal = 0
    const t = this.targetPos(true), x = clamp(t.x + (t.x < this.x ? 180 : -180), 330, 1590)
    yield* this.fly(x, LOW, 650)
    Fx.text(this.x, this.y - 190, pick(['LET ME LOOK AT YOU', 'HMM. SMALL.', 'MY EYE IS DRY', 'DO HOLD STILL', 'QUITE.']), '#ffd0e4', 34)
    yield seconds
    this.lidGoal = 1
    Sfx.play('step', 0.8, 1.6)
    yield 0.18
    yield* this.fly(this.x, 400, 650)
    this.lidGoal = 0
  }

  /** A thin line shows the way, then a beam runs along the floor. Ledges give shelter; block works too. */
  *sweep() {
    for (let pass = 0; pass < (this.phase === 3 ? 2 : 1); pass++) {
      const d = pass ? -this._d : this.targetPos().x > 960 ? 1 : -1
      this._d = d
      yield* this.fly(960 - d * 420, 370)
      const a0 = Math.atan2(FLOOR - this.y, 960 - d * 800 - this.x)
      const first = this.ray(a0)
      Fx.warnLine(first.x, first.y, first.x2, first.y2, 40, 0.8)
      Fx.warnLine(960 - d * 800, FLOOR - 12, 960 + d * 820, FLOOR - 12, 24, 0.8)
      Sfx.play('laser_charge')
      yield 0.8
      Sfx.play('laser_beam')
      const b = { w: 30, color: PINK }, floorFrom = 960 - d * 800
      this.beams = [b]
      let t = 0
      const time = this.phase === 1 ? 2.3 : 1.9
      while (t < time) {
        t += Game.dt
        // the end walks along the floor at a steady pace
        const x = floorFrom + d * 1620 * ease.io(t / time)
        Object.assign(b, this.ray(Math.atan2(FLOOR - this.y - this.bob, x - this.x)))
        this.burnBeam(b, 28)
        yield 0
      }
      this.beams = []
      yield 0.3
    }
  }

  /** Lasers that bounce off the walls. Parry them back: it hurts him even through the lid. */
  *bolts() {
    yield* this.fly(clamp(this.targetPos().x + pick([-500, 500]), 300, 1620), 390)
    for (let v = 0; v < this.phase; v++) {
      const t = this.targetPos(), base = Math.atan2(t.y - this.y, t.x - this.x), n = this.phase === 1 ? 3 : 4
      const angles = Array.from({ length: n }, (_, i) => base + (i - (n - 1) / 2) * 0.28)
      for (const a of angles) {
        const b = this.ray(a, 800)
        Fx.warnLine(b.x, b.y, b.x2, b.y2, 14, 0.55)
      }
      Sfx.play('charge', 0.8, 1.4)
      yield 0.55
      for (const a of angles) this.bolt(a)
      Sfx.play('shoot_laser')
      yield 0.55
    }
    yield 0.5
  }
  bolt(a, speed = 620) {
    const o = this.from(this.x + Math.cos(a), this.y + this.bob + Math.sin(a))
    Shot.spawn(o.x, o.y, Math.cos(a) * speed, Math.sin(a) * speed, {
      dmg: 20, knock: 500, r: 12, bounces: 3, life: 3.4, color: PINK, art: drawBolt,
      // a parried bolt goes home and bites
      onHit: (target, s) => { if (s.team === 'player' && target === this && this.lid > 0.6) this.takeHit(30) },
    })
  }

  /** Little eyes that hover and spit. */
  *drones() {
    yield* this.fly(960, 390)
    Fx.text(this.x, this.y - 190, 'NEPHEWS! ASSIST!', GOLD, 40)
    Sfx.play('pop', 1, 0.6)
    yield 0.4
    const n = Math.min(this.phase === 1 ? 2 : 3, 4 - this.drones().length)
    for (let i = 0; i < n; i++) {
      new Drone(this.x, this.y + 30, { side: i % 2 ? 1 : -1, slot: i }).add()
      Sfx.play('pop')
      yield 0.3
    }
    for (let i = 0; i < this.phase; i++) {
      yield 0.5
      const t = this.targetPos(), a = Math.atan2(t.y - this.y, t.x - this.x)
      Fx.warnLine(this.x, this.y, t.x, t.y, 14, 0.45)
      yield 0.45
      this.bolt(a, 750)
      Sfx.play('shoot_laser')
    }
    yield 0.4
  }

  /** Columns of light with gaps, the lid shut meanwhile. Stand between, then move. */
  *grid() {
    yield* this.fly(960, 350)
    this.lidGoal = 1
    Fx.text(this.x, this.y + 200, 'GEOMETRY!', GOLD, 46)
    const start = rnd(80, 200)
    for (let v = 0; v < (this.phase === 3 ? 3 : 2); v++) {
      const xs = []
      for (let x = start + (v % 2) * 160; x < 1840; x += 320) xs.push(x)
      for (const x of xs) Fx.warnLine(x, -200, x, FLOOR, 90, 0.95)
      Sfx.play('warn')
      yield 0.95
      Sfx.play('laser_beam')
      Fx.shake(9)
      this.beams = xs.map(x => ({ x, y: -200, x2: x, y2: Game.world.rayEnd(x, -200, x, FLOOR, true).y, w: 74, color: PINK }))
      yield* this.hold(0.35)
      this.beams = []
      yield 0.15
    }
    this.lidGoal = 0
  }
  /** Keeps the drawn beams burning. */
  *hold(seconds) {
    let t = 0
    while (t < seconds) {
      t += Game.dt
      for (const b of this.beams) this.burnBeam(b)
      yield 0
    }
  }

  /** Blinks around and shoots from each place. */
  *blink() {
    for (let i = 0; i < 3; i++) {
      this.lidGoal = 1
      yield 0.2
      yield* this.over(0.2, t => { this.alphaK = 1 - t })
      const t = this.targetPos()
      this.x = clamp(t.x + (i % 2 ? 1 : -1) * rnd(350, 600), 250, 1670)
      this.y = rnd(360, 560)
      Sfx.play('teleport')
      Fx.ring(this.x, this.y, 220, PINK, 0.4)
      yield* this.over(0.2, t => { this.alphaK = t })
      this.lidGoal = 0
      const now = this.targetPos(), a = Math.atan2(now.y - this.y, now.x - this.x)
      for (const off of [-0.22, 0, 0.22]) Fx.warnLine(this.x, this.y, this.x + Math.cos(a + off) * 700, this.y + Math.sin(a + off) * 700, 14, 0.45)
      yield 0.45
      for (const off of [-0.22, 0, 0.22]) this.bolt(a + off, 700)
      Sfx.play('shoot_laser')
      yield 0.35
    }
  }

  /** Rays from the dome that hunt players. The floating mirrors stop them. */
  *ceiling() {
    yield* this.fly(960, 350)
    Fx.text(this.x, this.y + 200, 'LOOK UP!', '#ff6a70', 46)
    for (let v = 0; v < 4; v++) {
      const marks = Game.world.players().map(p => p.x)
      marks.push(clamp(marks[0] === undefined ? 960 : marks[0] + pick([-340, 340]), 150, 1770))
      const cols = marks.map(x => ({ x, y: -200, x2: x, y2: Game.world.rayEnd(x, -200, x, FLOOR, true).y, w: 96, color: '#ff3040' }))
      for (const c of cols) Fx.warnLine(c.x, c.y, c.x, c.y2, 96, 0.75)
      Sfx.play('warn')
      yield 0.75
      Sfx.play('laser_beam', 0.8, 1.3)
      Fx.shake(8)
      for (const c of cols) c.y2 = Game.world.rayEnd(c.x, -200, c.x, FLOOR, true).y // the mirror moved
      this.beams = cols
      yield* this.hold(0.3)
      this.beams = []
      yield 0.1
    }
  }

  /** Four beams in a slow wheel. Jump them as they come by. */
  *cross() {
    const d = pick([-1, 1])
    yield* this.fly(960, 600, 600)
    const start = Math.PI / 4
    for (let i = 0; i < 4; i++) {
      const b = this.ray(start + i * Math.PI / 2)
      Fx.warnLine(b.x, b.y, b.x2, b.y2, 34, 1.1)
    }
    Fx.text(this.x, this.y - 180, d > 0 ? 'ROUND WE GO  >>' : '<<  ROUND WE GO', '#ff6a70', 40)
    Sfx.play('laser_charge')
    yield 1.1
    Sfx.play('laser_beam', 1, 0.8)
    let t = 0
    while (t < 3.6) {
      t += Game.dt
      this.spin = start + d * 0.55 * (t < 0.7 ? t * t / 1.4 : t - 0.35)
      this.beams = [0, 1, 2, 3].map(i => ({ ...this.ray(this.spin + i * Math.PI / 2), w: 26, color: '#ff3040' }))
      for (const b of this.beams) this.burnBeam(b, 26)
      yield 0
    }
    this.beams = []
    yield 0.2
  }

  raise() {
    for (const p of this.plates()) p.gone = true
    for (let i = 0; i < 3; i++) new Plate(this.x, this.y, { boss: this, a: i * TAU / 3 }).add()
    this._plated = true
  }
  step(dt) {
    super.step(dt)
    // all plates broken: the monocle drops and he sits dazed on the floor
    if (this._plated && this.fighting && !this.dead && !this.invulnerable && !this.plates().length) {
      this._plated = false
      this.interrupt()
      Fx.clearWarnings()
      this.run(this._daze())
    }
  }
  *_daze() {
    this.dazed = true
    this.lidGoal = 0.25
    Fx.text(this.x, this.y - 180, 'MY MONOCLE!', GOLD, 52)
    Sfx.play('crumble', 1, 1.5)
    yield* this.fly(clamp(this.x, 350, 1570), FLOOR - R - 4, 800)
    Fx.shake(14)
    yield 3
    this.dazed = false
    yield* this.fly(this.x, 400)
    yield* this._loop()
  }

  interrupt() {
    this.beams = []
    this.dazed = false
    this.alphaK = 1
    this.lidGoal = 0
  }
  *phaseIn(phase) {
    this.lidGoal = 1
    yield* this.fly(960, 420)
    for (let i = 0; i < 3; i++) {
      Sfx.play('charge', 1, 0.7 + i * 0.3)
      Fx.ring(this.x, this.y, 180 + i * 90, PINK, 0.4)
      Fx.shake(8 + i * 5)
      yield 0.22
    }
    this.lidGoal = 0
    Sfx.play('boss_roar', 1, phase === 3 ? 0.9 : 1.2)
    Fx.shake(24)
    Fx.flash(this.x, this.y, 260, '#ff80b0', 0.25)
    Fx.text(this.x, this.y + 210, phase === 2 ? 'SHIELDS, IF YOU PLEASE!' : 'NOW I AM CROSS.', phase === 2 ? GOLD : '#ff5060', 56)
    if (phase === 2) this.raise()
    else for (const p of this.plates()) p.kill()
    if (phase === 3) this._plated = false
    yield 0.9
  }
  *death() {
    this.alphaK = 1
    this.lidGoal = 0
    this.dazed = false
    for (const e of Game.world.enemies) if (e !== this) e.kill()
    Fx.text(this.x, this.y - 190, 'HOW... RUDE!', GOLD, 56)
    const x0 = this.x, y0 = this.y
    let next = 0
    yield* this.over(2, k => {
      this.x = x0 + rnd(-16, 16) * k
      this.y = y0 + rnd(-16, 16) * k
      this.lidGoal = Math.sin(k * 30) > 0.3 ? 0.7 : 0
      if (k > next) {
        next += 0.09
        const a = rnd(TAU)
        Fx.line(this.x, this.y, this.x + Math.cos(a) * 1400, this.y + Math.sin(a) * 1400, pick([PINK, '#ffffff', GOLD]), rnd(8, 22), 0.25)
        Combat.explode(this.x + rnd(-90, 90), this.y + rnd(-90, 90), 55, 0, 'player', PINK)
      }
    })
    Sfx.play('splash')
    Combat.explode(this.x, this.y, 300, 0, 'player', PINK)
    Fx.chunks(this.x, this.y, '#f4eef8', 30, 1100, 30)
    Fx.chunks(this.x, this.y, GOLD, 16, 900, 22)
    Fx.chunks(this.x, this.y, '#4a3a6a', 20, 800, 36)
    this.hidden = true
    // only the hat is left, floating down
    const hat = { x: this.x, y: this.y - 140 }
    Game.world.level.hat = hat
    this.also(this.move(this.x + 60, FLOOR - 4, 1.5, ease.in, hat))
    yield 1.6
    Fx.text(hat.x, hat.y - 90, 'plop', '#ffffff', 34)
  }

  draw(ctx) {
    const x = this.x, y = this.y + this.bob, A = this.alphaK, red = this.red, lid = this.lid
    if (A <= 0.01) return
    ctx.globalAlpha = A
    const iris = mix('#ff4fa0', '#ff1818', red), metal = mix(mix('#5b4a86', '#7a2440', red), '#ffffff', this.flash * 0.7)
    glow(ctx, x, y, 290, iris, (0.45 + red * 0.2 * (1 + Math.sin(this.age * 8))) * A)
    // small orbiting parts
    const orbit = (front) => {
      for (let i = 0; i < 5; i++) {
        const a = this.age * (0.9 + red) + i * TAU / 5
        if (Math.sin(a) > 0 !== front) continue
        const px = x + Math.cos(a) * 172, py = y + 18 + Math.sin(a) * 46
        poly(ctx, [px, py - 19, px + 13, py, px, py + 19, px - 13, py], metal, EDGE, 4)
        circle(ctx, px, py, 4.5, iris)
      }
    }
    orbit(false)
    circle(ctx, x, y, R + 16, EDGE)
    circle(ctx, x, y, R + 10, metal)
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + this.age * 0.2; circle(ctx, x + Math.cos(a) * (R + 3), y + Math.sin(a) * (R + 3), 4, GOLD) }
    circle(ctx, x, y, R - 5, EDGE)
    circle(ctx, x, y, R - 9, mix(mix('#f6f0fa', '#ffc8c8', red), '#ffffff', this.flash))
    for (let i = 0; i < 4 + red * 5; i++) { // veins
      const a = i * 2.4 + 0.6, c = Math.cos(a), s = Math.sin(a)
      line(ctx, [x + c * (R - 12), y + s * (R - 12), x + c * 76 - s * 9, y + s * 76 + c * 9, x + c * 62 + s * 4, y + s * 62 - c * 4], alpha('#d8304a', 0.55), 3)
    }
    // iris and pupil follow the player
    const n = norm(this.look.x - x, this.look.y - y), far = this.dazed ? 8 : 34
    const ix = x + n.x * far + (this.dazed ? Math.cos(this.age * 7) * 18 : 0), iy = y + n.y * far + (this.dazed ? Math.sin(this.age * 7) * 18 : 0)
    circle(ctx, ix, iy, 50, EDGE)
    circle(ctx, ix, iy, 45, iris)
    circle(ctx, ix, iy, 32, mix(iris, '#ffffff', 0.3))
    for (let i = 0; i < 14; i++) { const a = i * TAU / 14 + this.age * 0.6; line(ctx, [ix + Math.cos(a) * 24, iy + Math.sin(a) * 24, ix + Math.cos(a) * 42, iy + Math.sin(a) * 42], mix(iris, '#000000', 0.35), 4) }
    ctx.fillStyle = '#12060f'
    ctx.beginPath(); ctx.ellipse(ix, iy, red > 0.5 ? 9 : 22 + Math.sin(this.age * 1.7) * 3, red > 0.5 ? 34 : 22, 0, 0, TAU); ctx.fill()
    circle(ctx, ix - 14, iy - 15, 10, '#ffffff')
    circle(ctx, ix + 12, iy + 12, 4, '#ffffff')
    glow(ctx, ix, iy, 70, iris, 0.6 * A)
    // lids: two metal shutters, plus a blink now and then
    const shut = Math.max(lid, this.age % 4.2 < 0.13 ? 1 : 0.1), r = R - 7
    ctx.save()
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip()
    const up = y - r + shut * r * 1.08, down = y + r - shut * r * 0.92
    for (const [edge, side] of [[up, -1], [down, 1]]) {
      ctx.beginPath()
      ctx.moveTo(x - r, y + side * r * 1.5)
      ctx.lineTo(x - r, edge - side * 4)
      ctx.quadraticCurveTo(x, edge + (side < 0 ? 26 : -18) * (1 - shut), x + r, edge - side * 4)
      ctx.lineTo(x + r, y + side * r * 1.5)
      ctx.fillStyle = metal
      ctx.fill()
      ctx.strokeStyle = EDGE
      ctx.lineWidth = 8
      ctx.stroke()
    }
    if (lid > 0.6) for (let k = -2; k <= 2; k++) line(ctx, [x + k * 34, y - 8, x + k * 40, y + 14], EDGE, 6) // lashes: he is armoured
    ctx.restore()
    // eyebrow, top hat, moustache
    const angry = this.phase * 9 - 9
    const tip = this.dazed ? -0.3 : Math.sin(this.age * 1.4) * 0.05
    line(ctx, [x - 86, y - 112 - angry * 0.3, x - 40, y - 134, x - 6, y - 118 + angry], EDGE, 22)
    line(ctx, [x + 6, y - 118 + angry, x + 40, y - 134, x + 86, y - 112 - angry * 0.3], EDGE, 22)
    ctx.save()
    ctx.translate(x + 22, y - 126 - (this.phase === 3 ? Math.abs(Math.sin(this.age * 6)) * 12 : 0))
    ctx.rotate(0.14 + tip)
    drawHat(ctx)
    ctx.restore()
    const wig = Math.sin(this.age * 3) * 6
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(x, y + R - 6)
      ctx.bezierCurveTo(x + s * 45, y + R - 30, x + s * 75, y + R + 34, x + s * 128, y + R - 14 + wig)
      ctx.bezierCurveTo(x + s * 98, y + R + 58, x + s * 32, y + R + 40, x, y + R + 14)
      ctx.closePath()
      ctx.fillStyle = mix('#e8e0f4', '#ffffff', this.flash)
      ctx.fill()
      ctx.strokeStyle = EDGE
      ctx.lineWidth = 5
      ctx.stroke()
    }
    // monocle on its chain
    const mx = this.dazed ? x + 130 : ix * 0.35 + (x + 42) * 0.65, my = this.dazed ? y + 104 : iy * 0.35 + (y - 6) * 0.65
    line(ctx, [mx + 56, my + 10, x + 128, y + 66, x + 104, y + 112 + wig], GOLD, 4)
    circle(ctx, mx, my, 57, alpha('#bfe8ff', 0.14))
    ctx.strokeStyle = EDGE
    ctx.lineWidth = 17
    ctx.beginPath(); ctx.arc(mx, my, 57, 0, TAU); ctx.stroke()
    ctx.strokeStyle = GOLD
    ctx.lineWidth = 9
    ctx.stroke()
    line(ctx, [mx - 34, my - 24, mx - 14, my - 40], '#ffffffb0', 7)
    orbit(true)
    ctx.globalAlpha = 1
    this.drawBeams(ctx)
  }
  drawBeams(ctx) {
    ctx.globalCompositeOperation = 'lighter'
    for (const b of this.beams) {
      const p = [b.x, b.y, b.x2, b.y2], w = b.w * (0.9 + 0.15 * Math.sin(this.age * 50))
      line(ctx, p, alpha(b.color, 0.25), w * 1.7)
      line(ctx, p, alpha(b.color, 0.75), w)
      line(ctx, p, '#ffffff', w * 0.35)
    }
    ctx.globalCompositeOperation = 'source-over'
    for (const b of this.beams) {
      glow(ctx, b.x, b.y, b.w * 2.2, b.color)
      glow(ctx, b.x2, b.y2, b.w * 3, b.color)
    }
  }
}

function drawHat(ctx) { // around the middle of the brim
  box(ctx, -38, -76, 76, 74, 8, '#1c1630', EDGE, 5)
  ctx.fillStyle = PINK
  ctx.fillRect(-35, -26, 70, 13)
  box(ctx, -62, -10, 124, 16, 8, '#1c1630', EDGE, 5)
  line(ctx, [-24, -64, -24, -36], '#ffffff50', 7)
}
function drawBolt(ctx, s) {
  glow(ctx, 0, 0, 52, s.team === 'player' ? '#7fd6ff' : PINK)
  line(ctx, [-30, 0, 8, 0], s.team === 'player' ? '#7fd6ff' : PINK, 13)
  line(ctx, [-18, 0, 8, 0], '#ffffff', 6)
}

/** A nephew: a small eye that hovers near a player and spits one slow bolt now and then. */
class Drone extends Minion {
  w = 46; h = 46
  hp = 18
  gravity = 0
  ghost = true
  contact = 12
  life = 18
  color = '#ff5fa8'
  cool = 2.2
  aimPoint() { return P(this.x, this.y) }
  shapes() { return [{ x: this.x, y: this.y, r: 27 }] }
  update(dt) {
    const c = Game.world.boss.targetPos(), tx = c.x + this.side * (170 + this.slot * 60), ty = c.y - 90 - this.slot * 50 + Math.sin(this.age * 3 + this.slot) * 90
    this.vx += ((tx - this.x) * 3 - this.vx * 1.8) * dt
    this.vy += ((ty - this.y) * 3 - this.vy * 1.8) * dt
    if ((this.cool -= dt) <= 0) {
      this.cool = rnd(2.6, 3.6)
      const a = Math.atan2(c.y - this.y, c.x - this.x)
      Fx.warnLine(this.x, this.y, c.x, c.y, 10, 0.5)
      Sfx.play('charge', 0.3, 2)
      Game.world.later(0.5, () => {
        if (this.gone) return
        Shot.spawn(this.x, this.y, Math.cos(a) * 560, Math.sin(a) * 560, { dmg: 14, knock: 350, r: 9, color: PINK, art: drawBolt, life: 2.5 })
        Sfx.play('shoot_laser', 0.5, 1.6)
      })
    }
  }
  draw(ctx) {
    const { x, y } = this, n = norm(Game.world.boss.look.x - x, Game.world.boss.look.y - y), flap = Math.sin(this.age * 22) * 10
    glow(ctx, x, y, 60, PINK, 0.6)
    for (const s of [-1, 1]) poly(ctx, [x + s * 20, y - 4, x + s * 48, y - 18 + flap, x + s * 42, y + 6 + flap * 0.5], '#5b4a86', EDGE, 3)
    circle(ctx, x, y, 27, EDGE)
    circle(ctx, x, y, 22, mix('#f6f0fa', '#ff5fa8', this.flash))
    circle(ctx, x + n.x * 8, y + n.y * 8, 11, PINK)
    circle(ctx, x + n.x * 10, y + n.y * 10, 5, EDGE)
    line(ctx, [x - 16, y - 22, x + 16, y - 16 - (this.slot % 2) * 6], EDGE, 7)
    box(ctx, x - 9, y - 40, 18, 14, 3, '#1c1630', EDGE, 3)
  }
}

/** A shield plate that circles the eye and soaks up hits. Break all three. */
class Plate extends Minion {
  w = 60; h = 60
  hp = 55
  gravity = 0
  ghost = true
  contact = 13
  life = 999
  color = GOLD
  aimPoint() { return P(this.x, this.y) }
  shapes() { return [{ x: this.x, y: this.y, r: 34 }] }
  update() {
    const b = this.boss
    this.a += Game.dt * 1.5
    this.x = b.x + Math.cos(this.a) * 205
    this.y = b.y + b.bob + Math.sin(this.a) * 150
    this.vx = this.vy = 0
    this.contact = b.alphaK < 0.5 || b.dazed ? 0 : 13
  }
  takeHit(dmg) { return super.takeHit(dmg, 0, 0) }
  draw(ctx) {
    ctx.save()
    ctx.translate(this.x, this.y)
    ctx.rotate(this.a)
    ctx.globalAlpha = this.boss.alphaK
    glow(ctx, 0, 0, 75, '#7fd6ff', 0.6)
    poly(ctx, [-12, -46, 20, -26, 26, 0, 20, 26, -12, 46, -4, 0], mix('#8fd8ff', '#ffffff', this.flash), EDGE, 5)
    line(ctx, [4, -24, 12, 0, 4, 24], '#ffffff', 5)
    if (this.hp < 30) line(ctx, [-6, -14, 16, -2, 2, 8, 18, 20], EDGE, 3)
    ctx.restore()
  }
}

/** A dark observatory. Two mirror slabs drift up in the dome: ledges, and shelter from rays from above. */
export class Level extends BaseLevel {
  skyTop = '#0b0a20'
  skyBottom = '#2c2456'
  solidColor = '#1d1838'
  accent = '#8f7cff'
  ambient = 'dust'
  spawns = [P(240, FLOOR), P(350, FLOOR), P(460, FLOOR), P(1680, FLOOR)]
  hat = null

  build() {
    this.addSolid(90, FLOOR, 1740, 260)
    this.addSolid(60, 240, 60, 740)
    this.addSolid(1800, 240, 60, 740)
    this.addLedge(120, 690, 230, 20, { art: mirror })
    this.addLedge(1570, 690, 230, 20, { art: mirror })
    this.mirrors = [this.addLedge(450, 690, 250, 20, { art: mirror }), this.addLedge(1220, 690, 250, 20, { art: mirror })]
  }
  update() {
    const s = Math.sin(this.time * 0.45)
    this.mirrors.forEach((m, i) => {
      m.x = (i ? 1220 - s * 230 : 450 + s * 230)
      m.y = 690 + Math.sin(this.time * 0.9 + i * 2) * 14
    })
  }

  paintBack(ctx) {
    // the slit of the dome with the night in it
    ctx.fillStyle = '#05061a'
    ctx.beginPath(); ctx.moveTo(660, 900); ctx.lineTo(660, 240); ctx.quadraticCurveTo(960, -320, 1260, 240); ctx.lineTo(1260, 900); ctx.fill()
    glow(ctx, 960, 300, 560, '#5a46c8', 0.5)
    for (let i = 0; i < 90; i++) circle(ctx, 680 + (i * 211) % 560, 60 + (i * 137) % 700, 1 + i % 3, alpha('#ffffff', 0.25 + (i % 4) * 0.18))
    circle(ctx, 1100, 250, 52, '#8f86c8')
    ctx.strokeStyle = '#b8a8ff50'
    ctx.lineWidth = 9
    ctx.beginPath(); ctx.ellipse(1100, 250, 100, 22, -0.3, 0, TAU); ctx.stroke()
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) { // ribs of the dome
        const x = 960 + s * (320 + i * 210)
        line(ctx, [x, 1100, x, 420, 960 + s * (300 + i * 60), -220], '#342c62', 26)
      }
      for (const y of [420, 640]) line(ctx, [960 + s * 320, y, 960 + s * 1500, y], '#342c62', 14)
    }
    // shelves of jars with smaller eyes
    for (const bx of [200, 1500]) for (let i = 0; i < 4; i++) {
      const x = bx + i * 70
      box(ctx, x, 560, 48, 70, 12, '#3a4a78', '#1a1636', 4)
      circle(ctx, x + 24, 598 + (i % 2) * 6, 13, '#b8b0d8')
      circle(ctx, x + 24 + (i % 3 - 1) * 4, 598 + (i % 2) * 6, 5, '#80305a')
      box(ctx, x + 4, 550, 40, 12, 3, '#6a5a30')
    }
    for (const bx of [185, 1485]) box(ctx, bx, 630, 288, 14, 4, '#43386a')
    // the great telescope on its tripod
    for (const x of [320, 430, 540]) line(ctx, [430, 690, x, 858], '#3a3266', 18)
    ctx.save()
    ctx.translate(430, 690)
    ctx.rotate(-0.68)
    box(ctx, -170, -34, 240, 68, 8, '#453b78', '#1a1636', 6)
    box(ctx, 60, -46, 250, 92, 8, '#53478c', '#1a1636', 6)
    for (const [x, h] of [[-176, 80], [52, 108], [290, 108]]) box(ctx, x, -h / 2, 26, h, 5, '#8a7440', '#1a1636', 5)
    box(ctx, -200, -15, 30, 30, 4, '#2a2450', '#1a1636', 5)
    ctx.fillStyle = '#ffffff18'
    ctx.fillRect(-150, -26, 430, 12)
    ctx.restore()
    circle(ctx, 430, 690, 26, '#8a7440')
    circle(ctx, 430, 690, 10, '#1a1636')
  }

  drawBack(ctx, time) {
    // turning rings of an orrery, and twinkles
    ctx.lineWidth = 6
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = alpha('#c8a850', 0.16)
      ctx.beginPath(); ctx.ellipse(960, 370, 250 + i * 90, 50 + 36 * Math.abs(Math.sin(time * 0.3 + i)), i * 0.4 - 0.4, 0, TAU); ctx.stroke()
      const a = time * (0.5 - i * 0.12) + i * 2, c = Math.cos(i * 0.4 - 0.4), s = Math.sin(i * 0.4 - 0.4)
      const px = Math.cos(a) * (250 + i * 90), py = Math.sin(a) * (50 + 36 * Math.abs(Math.sin(time * 0.3 + i)))
      circle(ctx, 960 + px * c - py * s, 370 + px * s + py * c, 13 - i * 2, ['#8a78c8', '#b07890', '#6890b0'][i])
    }
    for (let i = 0; i < 7; i++) glow(ctx, 700 + (i * 331) % 520, 100 + (i * 197) % 600, 18, '#ffffff', Math.max(0, Math.sin(time * 2 + i * 1.9)) * 0.8)
    for (const x of [150, 1770]) { // lamps
      glow(ctx, x, 330, 130, '#8f7cff', 0.5 + 0.08 * Math.sin(time * 3 + x))
      circle(ctx, x, 330, 16, '#d8d0ff')
    }
  }

  drawFront(ctx) {
    if (!this.hat) return
    ctx.save()
    ctx.translate(this.hat.x, this.hat.y)
    ctx.rotate(Math.sin(this.time * 6) * 0.15 * clamp((FLOOR - this.hat.y) / 200, 0, 1))
    drawHat(ctx)
    ctx.restore()
  }
}

function mirror(ctx, s) {
  const { x, y, w } = s
  glow(ctx, x + w / 2, y + 26, 90, '#7fd6ff', 0.45)
  box(ctx, x, y, w, 22, 9, '#6a5aa8', EDGE, 4)
  ctx.fillStyle = '#bfeaff'
  ctx.fillRect(x + 8, y + 3, w - 16, 7)
  for (let i = 0; i < 3; i++) line(ctx, [x + 30 + i * 80, y + 3, x + 18 + i * 80, y + 10], '#ffffff', 4)
  poly(ctx, [x + w / 2 - 26, y + 22, x + w / 2 + 26, y + 22, x + w / 2, y + 42], '#a8904a', EDGE, 3)
}
