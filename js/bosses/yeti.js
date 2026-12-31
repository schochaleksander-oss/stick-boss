// SNOW PROBLEM: a furry yeti on a frozen lake. Snowballs, a rolling charge, falling icicles, ice breath,
// jumps that break the ice, and in phase 3 a blizzard with snowmen.
import { Game } from '../core/game.js'
import { Boss as Base } from '../core/boss.js'
import { Level as BaseLevel } from '../core/level.js'
import { Combat } from '../core/combat.js'
import { Shot } from '../core/shot.js'
import { Minion } from '../core/minion.js'
import { Fx } from '../core/fx.js'
import { Sfx } from '../audio.js'
import { P, TAU, alpha, box, circle, clamp, ease, glow, lerp, line, mix, pick, poly, rnd, toward } from '../core/util.js'

const G = 2600, FLOOR = 860, BED = 978, EDGE = '#0c0c14'
const FUR = '#dcebf7', SHADE = '#9dbbda', SKIN = '#6d88b4'
const REST = [P(165, -45), P(-150, -55)] // front, back hand; x forward, y from the feet

export class Boss extends Base {
  maxHp = 2200
  w = 120; h = 250
  face = -1
  walk = 0
  fly = false
  ball = false   // rolled up
  spin = 0
  hands = REST.map(p => ({ ...p }))
  goal = [null, null]
  holding = false // a snowball in the front hand
  crouch = 0; squat = 0
  mouth = 0       // 0..1 open
  blow = null     // ice breath: {a: angle}
  bald = false    // death: the fur is gone
  _blink = 2

  aimPoint() { return P(this.x, this.y - (this.ball ? 85 : 130)) }
  shapes() {
    if (this.ball) return [{ x: this.x, y: this.y - 85, r: 88, mult: 0.6 }]
    const y = this.y + this.squat * 40
    return [{ x: this.x, y: y - 70, x2: this.x, y2: y - 150, r: 82 }, { x: this.x + this.face * 26, y: y - 232, r: 58, mult: 1.6, part: 'head' },
      ...this.hands.map((h, i) => ({ x: this.x + this.face * (i ? -88 : 104), y: y - (i ? 172 : 148), x2: this.x + this.face * h.x, y2: this.y + h.y - 14, r: 32, mult: 0.7, part: 'arm' }))]
  }

  enter() { this.x = 2400; this.y = FLOOR; this.ball = true }
  *intro() {
    this.face = -1
    Sfx.play('rumble')
    yield* this.over(1.1, t => { this.x = 2400 - 980 * t; this.spin -= 0.11; this.trail() }, ease.out)
    this.unroll()
    yield 0.35
    this.goal = [P(180, -320), P(-130, -330)]
    this.mouth = 1
    Sfx.play('boss_roar', 1, 0.8)
    Fx.shake(18)
    yield* this.shakeIcicles(8)
    for (let i = 0; i < 4; i++) { // beats his chest
      this.goal = i % 2 ? [P(60, -105), P(-140, -250)] : [P(190, -240), P(-20, -125)]
      Sfx.play('slam', 0.4, 1.3)
      Fx.shake(6)
      yield 0.13
    }
    this.goal = [null, null]
    this.mouth = 0
  }
  trail() {
    Fx.smoke(this.x - this.face * 60, this.y - 10, '#ffffff', 1, 30, 120, 0.5)
    Fx.burst(this.x - this.face * 40, this.y, '#ffffff', 1, { speed: 300, spread: 1.2, size: 8 })
  }
  unroll() {
    this.ball = false
    this.spin = 0
    this.squat = 1
    this.snowBoom(this.x, this.y - 80, 34)
    Sfx.play('slam')
    Fx.shake(14)
  }
  snowBoom(x, y, n) {
    Fx.burst(x, y, '#ffffff', n, { speed: 620, size: 13, life: 0.7 })
    Fx.smoke(x, y, '#eaf6ff', 9, 44, 320, 0.5)
  }
  *shakeIcicles(n) {
    for (let i = 0; i < n; i++) Fx.chunks(rnd(200, 1720), 40, '#cfeeff', 2, 120, 12)
    yield 0.15
  }

  update(dt) {
    const w = Game.world
    if (!this.dead && !this.fly) {
      this.x += this.walk * dt
      this.y = toward(this.y, w.groundY(this.x, FLOOR - 60, 400) ?? FLOOR, 500 * dt)
    } else if (this.fly) {
      this.vy += G * dt
      this.x += this.vx * dt
      this.y += this.vy * dt
    }
    if (!this.dead) this.x = clamp(this.x, 220, this.fighting ? 1700 : 2500)
    this.squat = toward(this.squat, this.crouch, dt * 5)
    const k = 1 - Math.exp(-16 * dt)
    this.hands.forEach((h, i) => {
      const walk = this.walk ? Math.sin(this.age * 11 + i * 3.14) * 40 : 0
      const g = this.goal[i] || P(REST[i].x + walk, REST[i].y + Math.sin(this.age * 2.2 + i) * 7 - Math.abs(walk))
      h.x += (g.x - h.x) * k
      h.y += (g.y - h.y) * k
    })
    this._blink -= dt
    if (this._blink < -0.12) this._blink = rnd(1.5, 3.5)
    if (this.phase === 3 && !this.dead && Math.random() < dt * 8) Fx.smoke(this.x + this.face * 30, this.y - 270, '#ff9a80', 1, 14, 60, 0.4) // steaming mad
  }

  look() { this.face = this.targetPos(true).x < this.x ? -1 : 1 }
  at(lx, ly) { return P(this.x + this.face * lx, this.y + ly) }

  *attack() {
    this.look()
    const gap = Math.abs(this.targetPos(true).x - this.x)
    const picks = ['snowballs', 'roll', 'pound']
    if (this.phase >= 2) picks.push('leap', 'breath', 'leap')
    if (this.phase === 3) picks.push('snowmen', 'breath')
    let next = pick(picks.filter(p => p !== this._last))
    if (gap < 280 && Math.random() < 0.65) next = 'swipe'
    if (this.phase === 3 && !this._called) next = 'snowmen'
    this._last = next
    yield* this[next]()
    yield [0.7, 0.5, 0.35][this.phase - 1]
  }

  /** Big backhand. Jump back or block. */
  *swipe() {
    for (let i = 0; i < (this.phase === 3 ? 2 : 1); i++) {
      this.look()
      this.goal = [P(180, -300), P(-160, -120)]
      this.mouth = 0.6
      const p = this.at(150, -90)
      Fx.warnCircle(p.x, p.y, 120, 0.55)
      Sfx.play('charge', 0.6, 0.7)
      yield 0.55
      this.goal = [P(235, -55), P(-60, -120)]
      Sfx.play('whoosh', 1, 0.6)
      yield 0.08
      if (Combat.hitCircle(p.x, p.y, 125, 24, 1200, 'enemy', P(this.x, this.y - 150))) Fx.text(p.x, p.y - 60, pick(['FWAP', 'SMACK', 'BRR']), '#bfeaff', 60)
      this.snowBoom(p.x, this.y - 10, 12)
      Fx.shake(9)
      yield 0.35
      this.goal = [null, null]
      this.mouth = 0
    }
  }

  /** Lobs snowballs. They slow, and a parry sends them back. */
  *snowballs() {
    for (let i = 0; i < this.phase + 1; i++) {
      this.look()
      this.crouch = 1
      this.goal[0] = P(90, -5)
      yield 0.22
      this.crouch = 0
      this.holding = true
      Sfx.play('step', 1, 0.5)
      this.goal[0] = P(180, -310)
      yield 0.4
      this.goal[0] = P(200, -210)
      this.holding = false
      const from = this.at(90, -300), to = this.targetPos(), t = clamp(Math.abs(to.x - from.x) / 850, 0.45, 1)
      Shot.spawn(from.x, from.y, (to.x - from.x) / t, (to.y - from.y) / t - 550 * t, {
        dmg: 15, knock: 750, gravity: 1100, r: 30, color: '#dff4ff', turn: false, art: (ctx, s) => drawBall(ctx, 0, 0, 30, s.age * 7 * Math.sign(s.vx)),
        onHit: f => { if (!f.blocking) f.slow?.(1.4) },
        onEnd: s => { this.snowBoom(s.x, s.y, 10); Sfx.play('pop', 0.7, 0.7) },
      })
      Sfx.play('throw', 1, 0.6)
      yield 0.18
      this.goal[0] = null
    }
  }

  /** Curls up and rolls through the arena. Jump it, or stand on a ledge. */
  *roll() {
    this.look()
    const f = this.face
    this.crouch = 1
    this.goal = [P(40, -60), P(-20, -60)]
    yield 0.2
    this.ball = true
    this.crouch = 0
    const passes = this.phase === 3 ? 2 : 1
    let d = f
    for (let n = 0; n < passes; n++) {
      const end = d > 0 ? 1700 : 220
      this.face = d
      Fx.warnLine(this.x, FLOOR - 85, end, FLOOR - 85, 170, 0.7)
      Sfx.play('engine', 0.8, 0.7)
      yield* this.over(0.7, () => { this.spin += d * 0.16; if (Math.random() < 0.2) this.trail() })
      Sfx.play('rumble')
      const v = 720 + this.phase * 70
      while (d > 0 ? this.x < end : this.x > end) {
        this.walk = d * v
        this.spin += d * v / 85 * Game.dt
        Combat.hitCircle(this.x, this.y - 85, 82, 22, 1000, 'enemy', P(this.x - d * 80, this.y))
        if (Math.random() < 0.3) this.trail()
        Fx.shake(3)
        yield 0
      }
      this.walk = 0
      this.snowBoom(end + d * 80, FLOOR - 90, 18)
      Fx.shake(16)
      Sfx.play('slam')
      d = -d
    }
    this.unroll()
    this.goal = [null, null]
    yield 0.6 // dizzy: hit him now
  }

  /** Both fists into the ice: icicles come down from above. */
  *pound() {
    this.look()
    this.goal = [P(175, -335), P(-110, -345)]
    this.mouth = 1
    Sfx.play('warn')
    const p = this.at(110, -20)
    Fx.warnCircle(p.x, FLOOR, 150, 0.6)
    yield 0.6
    this.goal = [P(150, -10), P(60, -10)]
    this.crouch = 1
    yield 0.1
    Combat.hitCircle(p.x, this.y - 30, 150, 24, 1200, 'enemy')
    this.slamFx(p.x, 24)
    Game.world.level.crack(p.x, 130, this.phase >= 2 ? 55 : 30)
    this.also(this.icicles(3 + this.phase * 2))
    yield 0.5
    this.crouch = this.mouth = 0
    this.goal = [null, null]
  }
  slamFx(x, power) {
    Sfx.play('slam')
    Fx.shake(power)
    Fx.ring(x, this.y, 280, '#cfeeff', 0.4)
    Fx.chunks(x, this.y - 10, '#bfe6ff', 12, 700)
    this.snowBoom(x, this.y, 16)
  }
  *icicles(n) {
    const aimed = this.targetPos().x
    for (let i = 0; i < n; i++) {
      const x = i === 0 ? aimed : i % 3 === 0 ? clamp(this.targetPos().x + rnd(-60, 60), 160, 1760) : rnd(160, 1760)
      Fx.warnLine(x, 20, x, FLOOR, 44, 0.75, '#9adcff')
      Game.world.later(0.75, () => {
        if (this.dead) return
        Shot.spawn(x, 30, 0, 500, {
          dmg: 12, knock: 500, gravity: 1800, r: 16, color: '#cfeeff', turn: false, art: drawIcicle,
          onEnd: s => { Fx.chunks(s.x, s.y, '#cfeeff', 9, 420, 13); Sfx.play('tink', 0.6, 0.7) },
        })
      })
      Fx.chunks(x, 30, '#cfeeff', 3, 100, 9)
      yield 0.16
    }
  }

  /** Jumps at the player; the landing breaks ice. */
  *leap() {
    for (let i = 0; i < this.phase - 1; i++) {
      this.look()
      this.crouch = 1
      this.goal = [P(20, -30), P(-60, -30)]
      yield 0.3
      this.crouch = 0
      const to = clamp(this.targetPos().x, 260, 1660), air = 0.9
      this.fly = true
      this.vx = (to - this.x) / air
      this.vy = -G * air * 0.5
      this.goal = [P(185, -325), P(-135, -340)]
      Sfx.play('jump', 1, 0.45)
      Fx.warnCircle(to, FLOOR, 170, air)
      yield 0.2
      yield* this.land()
      this.goal = [P(180, -10), P(-160, -10)]
      this.squat = 1
      Combat.hitCircle(this.x, this.y - 40, 170, 24, 1200, 'enemy')
      this.slamFx(this.x, 30)
      Game.world.level.crack(this.x, 170, 60)
      yield 0.35
      this.goal = [null, null]
    }
    yield 0.2
  }
  *land() {
    for (let t = 0; t < 2.5 && !(this.vy > 0 && this.y >= FLOOR); t += 0.02) yield 0.02
    this.fly = false
    this.vx = this.vy = 0
    this.y = Math.min(this.y, FLOOR)
  }

  /** Freezing breath in a sweeping cone. Get above it, behind him, or block. */
  *breath() {
    this.look()
    this.goal = [P(180, -120), P(-150, -200)]
    this.mouth = 1
    const m = () => this.at(70, -205), low = 0.34, high = -0.2
    const dir = a => this.face > 0 ? a : Math.PI - a
    Fx.warnLine(m().x, m().y, m().x + Math.cos(dir(0.15)) * 620, m().y + Math.sin(dir(0.15)) * 620, 190, 0.75, '#80d8ff')
    Sfx.play('charge', 1, 0.6)
    yield 0.75
    Sfx.play('freeze')
    this.blow = { a: 0 }
    let tick = 0
    yield* this.over(1.5 + this.phase * 0.2, t => {
      const a = this.blow.a = dir(low + (high - low) * (0.5 - Math.cos(t * TAU * 1.5) / 2))
      const p = m()
      for (let i = 0; i < 2; i++) {
        const b = a + rnd(-0.16, 0.16)
        Fx.burst(p.x, p.y, pick(['#ffffff', '#bfeaff', '#80d8ff']), 1, { speed: 1300, dir: b, spread: 0.02, size: 13, life: 0.5, g: 0 })
      }
      if ((tick += Game.dt) < 0.1) return
      tick = 0
      Sfx.play('hiss', 0.3, 0.8)
      const end = P(p.x + Math.cos(a) * 640, p.y + Math.sin(a) * 640)
      for (const f of Game.world.players()) {
        const s = f.shape()
        if (Combat.find(p.x, p.y, end.x, end.y, 62, 'enemy', false).some(h => h.target === f)) {
          if (f.takeHit(7, this.face * 160, -60, p.x, s.y)) f.slow(2.2)
        }
      }
    })
    this.blow = null
    this.mouth = 0
    this.goal = [null, null]
    yield 0.4
  }

  /** Phase 3: whistles up little snowmen (never more than 4). */
  *snowmen() {
    this._called = true
    this.goal = [P(185, -290), P(-150, -300)]
    this.mouth = 1
    Sfx.play('roar_big', 0.7, 1.4)
    const alive = Game.world.enemies.filter(e => e instanceof Snowman && !e.gone).length
    const spots = [260, 1660, 420, 1500].slice(0, Math.min(2, 4 - alive))
    for (const x of spots) Fx.warnCircle(x, FLOOR - 40, 60, 0.7, '#80d8ff')
    yield 0.7
    for (const x of spots) {
      new Snowman(x, FLOOR - 2).add()
      this.snowBoom(x, FLOOR - 40, 16)
    }
    Sfx.play('pop', 1, 0.6)
    yield 0.4
    this.mouth = 0
    this.goal = [null, null]
  }

  interrupt() {
    this.walk = this.crouch = this.mouth = 0
    if (this.ball) this.unroll()
    this.fly = this.holding = false
    this.blow = null
    this.vx = this.vy = 0
    this.goal = [null, null]
  }
  *phaseIn(phase) {
    yield* this.over(0.25, () => { this.y = toward(this.y, FLOOR, 8) })
    this.mouth = 1
    this.goal = [P(185, -320), P(-150, -330)]
    const p = this.aimPoint()
    Sfx.play('boss_roar', 1, phase === 3 ? 1.1 : 0.85)
    Fx.shake(22)
    Fx.ring(p.x, p.y, 520, '#bfeaff', 0.6)
    Fx.text(p.x, p.y - 240, phase === 2 ? 'THE ICE IS THIN' : 'BLIZZARD!', '#bfeaff', 64)
    for (let i = 0; i < 6; i++) {
      this.goal = i % 2 ? [P(60, -105), P(-150, -260)] : [P(195, -250), P(-20, -125)]
      Sfx.play('slam', 0.5, 1.2)
      Fx.shake(9)
      yield 0.14
    }
    if (phase === 3) {
      Game.world.level.storm = true
      Sfx.play('thunder', 0.6, 0.6)
      this._called = false
    }
    this.goal = [null, null]
    this.mouth = 0
    yield 0.2
  }

  *death() {
    Game.world.level.storm = false
    this.mouth = 1
    this.goal = [P(180, -300), P(-140, -300)]
    for (let i = 0; i < 7; i++) {
      this.x += i % 2 ? 24 : -24
      this.flash = 1
      this.snowBoom(this.x + rnd(-100, 100), this.y - rnd(40, 250), 10)
      Fx.chunks(this.x, this.y - 140, FUR, 7, 600, 20)
      Sfx.play('boss_hurt', 1, 1 + i * 0.09)
      yield 0.17
    }
    Combat.explode(this.x, this.y - 140, 200, 0, 'player', '#bfeaff')
    Fx.chunks(this.x, this.y - 150, FUR, 40, 1000, 34)
    this.snowBoom(this.x, this.y - 140, 50)
    this.bald = true
    yield 0.7
    Fx.text(this.x, this.y - 170, '...brr!', '#ffffff', 44)
    Sfx.play('boing', 1, 1.5)
    yield 0.6
    this.face = this.x > 960 ? 1 : -1
    const from = this.x
    yield* this.over(1.3, t => { this.x = from + this.face * t * 1100; if (Math.random() < 0.15) this.trail() }, ease.in)
    this.hidden = true
  }

  draw(ctx) {
    ctx.save()
    ctx.translate(this.x, this.y)
    if (this.ball) this.drawRoll(ctx)
    else {
      ctx.scale(this.face, 1)
      if (this.bald) this.drawBald(ctx)
      else this.drawBody(ctx)
    }
    ctx.restore()
    if (this.blow) {
      const p = this.at(70, -205), a = this.blow.a
      for (let i = 1; i < 6; i++) glow(ctx, p.x + Math.cos(a) * i * 110, p.y + Math.sin(a) * i * 110, 40 + i * 20, '#80d8ff', 0.4)
    }
  }
  drawRoll(ctx) {
    ctx.translate(0, -85)
    drawBall(ctx, 0, 0, 88, this.spin, this.flash * 0.4)
    ctx.rotate(this.spin)
    shag(ctx, -30, -46, 36, 24, 12, 12, FUR, this.age)
    shag(ctx, 38, 40, 30, 22, 10, 10, SHADE, this.age)
    ctx.rotate(-this.spin)
    ctx.beginPath(); ctx.ellipse(this.face * 30, 0, 46, 36, 0, 0, TAU)
    ctx.fillStyle = SKIN; ctx.fill(); ctx.strokeStyle = EDGE; ctx.lineWidth = 4; ctx.stroke()
    line(ctx, [this.face * 30 - 16, 20, this.face * 30, 14, this.face * 30 + 16, 20], EDGE, 4)
    for (const s of [-1, 1]) { // the grumpy face peeks out
      const x = this.face * 30 + s * 20
      circle(ctx, x, -6, 13, '#ffffff')
      circle(ctx, x + this.face * 4, -4, 5, EDGE)
      line(ctx, [x - 14 * s, -24, x + 13 * s, -13], EDGE, 7)
    }
  }
  drawBody(ctx) {
    const br = Math.sin(this.age * 2.4) * 4, sq = this.squat * 40, f = c => mix(c, '#ffffff', this.flash * 0.4)
    const rage = this.phase === 3 ? 0.18 + 0.1 * Math.sin(this.age * 8) : 0
    const fur = f(mix(FUR, '#ff8a70', rage)), shade = f(mix(SHADE, '#e8604a', rage)), skin = f(mix(SKIN, '#c8484a', rage * 2.2))
    const step = this.walk ? Math.sin(this.age * 11) * 28 : 0
    const arm = (i, col) => {
      const h = this.hands[i], sx = i ? -88 : 104, sy = (i ? -172 : -148) + sq - br, lift = clamp((sy - h.y) / 150, 0, 1)
      const ex = (sx + h.x) / 2 + (i ? -20 : 22 + 60 * lift), ey = (sy + h.y) / 2 + 8 // a raised elbow swings out, clear of the face
      limb(ctx, [sx, sy, ex, ey, h.x, h.y - 18], [44, 32, 28], col)
      shag(ctx, h.x, h.y - 10, 44, 34, 9, 7, skin, 0)
      for (let k = -1; k < 2; k++) line(ctx, [h.x + k * 18 + 8, h.y + 2, h.x + k * 20 + 14, h.y + 22], '#e8eef8', 8)
    }
    arm(1, shade)
    for (const [x, o, c] of [[-52, -step, shade], [52, step, fur]]) { // legs and feet
      limb(ctx, [x * 0.8, -96 + sq, x + o, -38 - Math.max(0, o) * 0.5], [38, 30], c)
      box(ctx, x + o - 34, -30 - Math.max(0, o) * 0.5, 84, 30, 14, skin, EDGE, 5)
    }
    shag(ctx, 0, -138 + sq - br / 2, 112 + br, 100 + br - sq * 0.3, 26, 20, fur, this.age)
    ctx.beginPath(); ctx.ellipse(18, -112 + sq, 60, 56 + br, 0, 0, TAU)
    ctx.fillStyle = f(mix('#c4dcf0', '#ff8a70', rage)); ctx.fill()
    for (const x of [-4, 40]) line(ctx, [x - 16, -136 + sq, x, -128 + sq, x + 16, -136 + sq], f('#8fb0d0'), 5) // chest
    for (const [x, y] of [[-70, -170], [-40, -198], [66, -130], [-76, -108]]) line(ctx, [x, y + sq, x - 7, y + 20 + sq, x + 3, y + 34 + sq], f('#c3daee'), 6)
    arm(0, mix(fur, shade, 0.35))
    this.drawHead(ctx, 26, -228 + sq * 1.2 - br, fur, shade, skin) // the face always stays free
    if (this.holding) drawBall(ctx, this.hands[0].x, this.hands[0].y - 52, 36, this.age)
  }
  drawHead(ctx, x, y, fur, shade, skin) {
    const p = this.targetPos(true), dx = clamp((p.x - this.x) * this.face / 200, -1, 1), dy = clamp((p.y - this.y + 228) / 260, -1, 1)
    for (const s of [-1, 1]) { // stubby horns
      poly(ctx, [x + s * 30, y - 46, x + s * 66, y - 74, x + s * 74, y - 100, x + s * 54, y - 92, x + s * 46, y - 62, x + s * 16, y - 58], '#d9c8a6', EDGE, 5)
    }
    shag(ctx, x, y, 70, 64, 18, 13, fur, this.age)
    ctx.beginPath()
    ctx.ellipse(x + 10, y + 8, 46, 40, 0, 0, TAU)
    ctx.fillStyle = skin; ctx.fill()
    ctx.strokeStyle = EDGE; ctx.lineWidth = 4; ctx.stroke()
    const blink = this._blink < 0 || this.dead && !this.bald
    for (const s of [-1, 1]) { // small grumpy eyes
      const ex = x + 14 + s * 17, ey = y - 3
      if (this.phase === 3) glow(ctx, ex, ey, 24, '#ff6040')
      if (blink) line(ctx, [ex - 8, ey, ex + 8, ey], EDGE, 4)
      else {
        circle(ctx, ex, ey, 9, this.phase === 3 ? '#ffe070' : '#ffffff')
        circle(ctx, ex + dx * 4, ey + dy * 4, 4, EDGE)
      }
      const angry = 4 + this.phase * 2
      line(ctx, [ex - 15 * s, ey - 17 + angry, ex + 13 * s, ey - 15 - angry * 0.5], fur, 12)
      line(ctx, [ex - 14 * s, ey - 13 + angry, ex + 12 * s, ey - 11 - angry * 0.5], EDGE, 4)
    }
    circle(ctx, x + 18, y + 13, 9, '#3f5482') // nose
    circle(ctx, x + 15, y + 10, 3, '#a9c0e8')
    if (this.mouth > 0.1) {
      const h = 17 * this.mouth
      ctx.beginPath(); ctx.ellipse(x + 14, y + 32, 24, h, 0, 0, TAU)
      ctx.fillStyle = '#3a1430'; ctx.fill(); ctx.stroke()
      for (const s of [-1, 1]) poly(ctx, [x + 14 + s * 18, y + 32 - h * 0.8, x + 14 + s * 7, y + 32 - h * 0.9, x + 14 + s * 12, y + 34], '#ffffff')
    } else {
      line(ctx, [x - 8, y + 37, x + 3, y + 29, x + 24, y + 29, x + 36, y + 37], EDGE, 4)
      for (const s of [-1, 1]) poly(ctx, [x + 14 + s * 17, y + 33, x + 14 + s * 9, y + 30, x + 14 + s * 15, y + 18], '#ffffff', EDGE, 2)
    }
  }
  /** Without fur: a tiny, cold, very offended creature. */
  drawBald(ctx) {
    const run = Math.sin(this.age * 22) * 14, shiver = Math.sin(this.age * 60) * 2, pink = '#f0a8b8'
    ctx.translate(shiver, 0)
    for (const s of [-1, 1]) line(ctx, [0, -46, s * 14 + run * s, -4], EDGE, 15), line(ctx, [0, -46, s * 14 + run * s, -4], pink, 8)
    line(ctx, [0, -46, 0, -74], EDGE, 24); line(ctx, [0, -46, 0, -74], pink, 16)
    for (const s of [-1, 1]) line(ctx, [0, -68, 20, -58 + s * 5, -4, -54 + s * 3], EDGE, 12), line(ctx, [0, -68, 20, -58 + s * 5, -4, -54 + s * 3], pink, 6)
    circle(ctx, 2, -96, 27, EDGE)
    circle(ctx, 2, -96, 23, pink)
    for (const s of [-1, 1]) {
      circle(ctx, 8 + s * 9, -98, 6, '#ffffff')
      circle(ctx, 10 + s * 9, -97, 2.5, EDGE)
      line(ctx, [8 + s * 3, -105, 8 + s * 16, -110], EDGE, 3)
    }
    line(ctx, [0, -82, 6, -86, 12, -82, 17, -86], EDGE, 3)
    box(ctx, -18, -58, 36, 17, 4, '#e8483f', EDGE, 3) // heart pants
  }
}

class Snowman extends Minion {
  hp = 28; w = 44; h = 76; color = '#dff4ff'; contact = 9; life = 30
  _hop = rnd(0.3, 1)
  update(dt) {
    const t = Game.world.players()[0]
    if (this.floor) {
      this.vx = toward(this.vx, 0, 2000 * dt)
      if ((this._hop -= dt) <= 0 && t) {
        this._hop = rnd(0.8, 1.3)
        const near = Game.world.players().reduce((a, b) => Math.abs(b.x - this.x) < Math.abs(a.x - this.x) ? b : a)
        this.vx = Math.sign(near.x - this.x) * 250
        this.vy = near.y < this.y - 100 || this.y > FLOOR + 40 ? -900 : -520
      }
    }
  }
  draw(ctx) {
    const { x, y } = this, c = mix('#eef8ff', '#ffffff', this.flash), sq = this.floor && this._hop < 0.2 ? 5 : 0
    for (const s of [-1, 1]) line(ctx, [x + s * 14, y - 36, x + s * 36, y - 52 + Math.sin(this.age * 9) * 6 * s], '#5a3d2a', 5)
    circle(ctx, x, y - 22 + sq / 2, 26, EDGE); circle(ctx, x, y - 22 + sq / 2, 22, c)
    circle(ctx, x, y - 56 + sq, 20, EDGE); circle(ctx, x, y - 56 + sq, 16, c)
    const d = Math.sign(this.vx) || 1
    for (const s of [-1, 1]) { circle(ctx, x + d * 4 + s * 6, y - 60 + sq, 3, EDGE); line(ctx, [x + d * 4 + s * 2, y - 65 + sq, x + d * 4 + s * 11, y - 69 + sq], EDGE, 3) }
    poly(ctx, [x + d * 6, y - 55 + sq, x + d * 28, y - 52 + sq, x + d * 6, y - 49 + sq], '#ff8a2a', EDGE, 2)
    box(ctx, x - 13, y - 90 + sq, 26, 18, 2, '#2a3250', EDGE, 3)
    box(ctx, x - 19, y - 75 + sq, 38, 6, 2, '#2a3250', EDGE, 3)
  }
}

/** A blob with a ragged fur edge. */
function shag(ctx, x, y, rx, ry, n, spike, fill, t) {
  ctx.beginPath()
  for (let i = 0; i <= n; i++) {
    const a = i / n * TAU, m = a - TAU / n / 2, k = spike + Math.sin(i % n * 7.3 + t * 3) * 2.5
    const px = x + Math.cos(a) * rx, py = y + Math.sin(a) * ry
    if (!i) ctx.moveTo(px, py)
    else ctx.quadraticCurveTo(x + Math.cos(m) * (rx + k * 1.6), y + Math.sin(m) * (ry + k * 1.6) + k * 0.5, px, py)
  }
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = EDGE
  ctx.lineWidth = 5
  ctx.lineJoin = 'round'
  ctx.stroke()
}
/** A shaggy arm or leg along [x, y, ..], radii[i] thick at point i: ragged blobs with one outline around all. */
function limb(ctx, pts, radii, fill) {
  ctx.beginPath()
  for (let i = 0; i < radii.length - 1; i++) for (let j = i ? 1 : 0; j <= 4; j++) {
    const k = j / 4, x = lerp(pts[i * 2], pts[i * 2 + 2], k), y = lerp(pts[i * 2 + 1], pts[i * 2 + 3], k), r = lerp(radii[i], radii[i + 1], k)
    ctx.moveTo(x + r, y)
    for (let n = 1; n <= 9; n++) {
      const a = n / 9 * TAU, m = a - TAU / 18
      ctx.quadraticCurveTo(x + Math.cos(m) * (r + 14), y + Math.sin(m) * (r + 14) + 3, x + Math.cos(a) * r, y + Math.sin(a) * r)
    }
  }
  ctx.strokeStyle = EDGE
  ctx.lineWidth = 10
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.fillStyle = fill
  ctx.fill() // covers the inner half of every outline
}
function drawBall(ctx, x, y, r, angle, flash = 0) {
  circle(ctx, x, y, r + 4, EDGE)
  circle(ctx, x, y, r, mix('#cfe6f7', '#ffffff', flash))
  circle(ctx, x - r * 0.14, y - r * 0.16, r * 0.76, mix('#eef8ff', '#ffffff', flash))
  for (let i = 0; i < 4; i++) {
    const a = angle + i * 1.6
    circle(ctx, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * (0.1 + i * 0.025), '#b4d4ec')
  }
}
function drawIcicle(ctx) {
  glow(ctx, 0, 0, 55, '#80d8ff', 0.7)
  poly(ctx, [-17, -46, 17, -46, 7, -6, 0, 30, -7, -6], '#d6f2ff', EDGE, 4)
  line(ctx, [-6, -40, -1, 6], '#ffffff', 5)
}

const FLOE_X = 560, FLOE_W = 160

/** A frozen mountain lake under the northern lights. Ice is slippery; the middle breaks into cold water. */
export class Level extends BaseLevel {
  skyTop = '#0b1030'
  skyBottom = '#3d6a8c'
  solidColor = '#3f6690'
  accent = '#e4f6ff'
  ambient = 'snow'
  spawns = [P(230, FLOOR), P(330, FLOOR), P(430, FLOOR), P(1640, FLOOR)]
  storm = false
  wind = 0
  floes = []
  _gust = 0
  _dir = 1

  build() {
    const ice = { friction: 0.2 }
    this.addSolid(90, FLOOR, FLOE_X - 90, 260, ice)
    this.addSolid(FLOE_X + FLOE_W * 5, FLOOR, 1830 - FLOE_X - FLOE_W * 5, 260, ice)
    this.addSolid(FLOE_X, BED, FLOE_W * 5, 150, { color: '#1c3350', accent: '#4f7ea6' })
    this.addSolid(60, 480, 60, 500)
    this.addSolid(1800, 480, 60, 500)
    this.addLedge(220, 670, 300, 22, ice)
    this.addLedge(1400, 670, 300, 22, ice)
    this.addLedge(810, 540, 300, 22, ice)
    for (let i = 0; i < 5; i++) this.floes.push({ x: FLOE_X + i * FLOE_W, solid: null, wait: 0 })
    for (const f of this.floes) this.grow(f)
  }
  grow(f) {
    f.solid = this.addBreakable(f.x + 1, FLOOR, FLOE_W - 2, 30, 100, '#8fd0f0', {
      friction: 0.2, art: drawFloe,
      onBreak: () => { f.solid = null; f.wait = 7; Sfx.play('splash') },
    })
  }
  /** Damage to the floes near x. */
  crack(x, r, dmg) {
    for (const f of this.floes) if (f.solid && x + r > f.x && x - r < f.x + FLOE_W) f.solid.takeHit(dmg)
  }
  update(dt) {
    const players = this.world.players()
    for (const f of this.floes) {
      if (f.solid || (f.wait -= dt) > 0) continue
      // only freeze over when nobody is in that hole
      if (players.some(p => p.y > FLOOR + 4 && p.x > f.x - 20 && p.x < f.x + FLOE_W + 20)) continue
      this.grow(f)
      Fx.smoke(f.x + FLOE_W / 2, FLOOR, '#dff4ff', 5, 26, 90)
      Sfx.play('freeze', 0.4, 1.3)
    }
    for (const p of players) if (p.y > FLOOR + 50 && p.x > FLOE_X && p.x < FLOE_X + FLOE_W * 5) {
      if (!p._wet) { Sfx.play('splash', 0.8); Fx.burst(p.x, 905, '#bfeaff', 16, { speed: 500, spread: 0.7, size: 9 }) }
      p._wet = true
      p.slow(0.4)
    } else p._wet = false
    if (!this.storm) { this.wind = 0; return }
    const before = this._gust
    this._gust = (this._gust + dt) % 6.5
    if (before < 0.1 && this._gust >= 0.1) {
      this._dir = -this._dir
      Sfx.play('warn')
      Fx.text(960, 420, this._dir > 0 ? 'WIND >>>' : '<<< WIND', '#dff4ff', 56)
    }
    this.wind = this._gust > 1.1 && this._gust < 4.2 ? this._dir * 170 : 0
    if (this.wind) {
      for (const p of players) p.x += this.wind * dt
      for (const b of this._bits) b.x += this.wind * 7 * dt
    }
  }
  paintBack(ctx) {
    for (let i = 0; i < 110; i++) circle(ctx, (i * 397) % 2700 - 380, (i * 211) % 520 - 160, 1 + i % 3 * 0.6, alpha('#ffffff', 0.25 + i % 4 * 0.12))
    glow(ctx, 360, 230, 260, '#cfe6ff', 0.6)
    circle(ctx, 360, 230, 74, '#eef6ff')
    circle(ctx, 336, 212, 14, '#d4e4f4'); circle(ctx, 384, 252, 20, '#d4e4f4')
    for (const [c, cap, base, h, w, off] of [['#1d3358', '#5d7ea6', 820, 520, 520, 0], ['#294a70', '#86a8c8', 900, 330, 380, 190]]) {
      for (let i = -2; i < 8; i++) {
        const x = i * w * 0.8 + off, top = base - h + (i * i * 71 % 150)
        poly(ctx, [x - w / 2, 1300, x - w / 2, base, x, top, x + w / 2, base, x + w / 2, 1300], c)
        const k = 0.28, sx = w / 2 * k, sy = (base - top) * k
        poly(ctx, [x, top, x + sx, top + sy, x + sx * 0.45, top + sy * 0.75, x + sx * 0.1, top + sy * 1.15, x - sx * 0.4, top + sy * 0.8, x - sx, top + sy], cap)
      }
    }
    for (let i = 0; i < 34; i++) { // pines on the far shore
      const x = i * 83 - 420 + i * 37 % 40, s = 0.7 + i * 53 % 10 / 15
      for (let k = 0; k < 3; k++) poly(ctx, [x - (36 - k * 8) * s, 870 - k * 30 * s, x, 870 - (62 + k * 30) * s, x + (36 - k * 8) * s, 870 - k * 30 * s], '#132643')
    }
    ctx.fillStyle = '#2b5075'
    ctx.fillRect(-400, 868, 2720, 450)
    for (let i = 0; i < 30; i++) line(ctx, [i * 97 % 2500 - 300, 890 + i * 41 % 180, i * 97 % 2500 - 200, 890 + i * 41 % 180], '#ffffff18', 4)
  }
  drawBack(ctx, time) {
    ctx.globalCompositeOperation = 'lighter'
    for (const [color, y, speed, a] of [['#35e0a0', 150, 0.5, 0.075], ['#6a78ff', 60, -0.35, 0.08], ['#40d0e8', 240, 0.7, 0.055]]) {
      const wave = x => y + (Math.sin(x * 0.0042 + time * speed) + Math.sin(x * 0.0017 - time * speed * 0.7)) * 55
      for (const tall of [190, 100, 36]) { // smooth curtains: bright at the lower edge
        const pts = []
        for (let x = -400; x <= 2320; x += 80) pts.push(x, wave(x) + 90 - tall - 26 * Math.sin(x * 0.013 + time * speed * 2) * (tall / 190))
        for (let x = 2320; x >= -400; x -= 80) pts.push(x, wave(x) + 90)
        poly(ctx, pts, alpha(color, a))
      }
    }
    ctx.globalCompositeOperation = 'source-over'
    for (let i = 0; i < 26; i++) { // icicles hanging from above
      const x = i * 101 - 340, h = 40 + i * 67 % 60
      poly(ctx, [x - 22, -200, x + 22, -200, x + 9, h * 0.3, x, h, x - 9, h * 0.3], '#9fcbe8')
    }
  }
  drawFront(ctx, time) {
    const x0 = FLOE_X, x1 = FLOE_X + FLOE_W * 5, pts = [x0, BED]
    for (let x = x0; x <= x1; x += 50) pts.push(x, 902 + Math.sin(x * 0.03 + time * 3) * 5)
    pts.push(x1, BED)
    poly(ctx, pts, '#2f86c080')
    line(ctx, pts.slice(2, -2), '#bfeaff90', 4)
    if (this.wind) {
      const d = Math.sign(this.wind)
      for (let i = 0; i < 34; i++) {
        const x = ((i * 331 + time * 1500 * d) % 2600 + 2600) % 2600 - 300, y = i * 173 % 900 + 60
        line(ctx, [x, y, x - d * (70 + i % 4 * 30), y - 8], '#ffffff55', 3 + i % 3)
      }
      ctx.fillStyle = '#cfe8ff14'
      ctx.fillRect(-400, -200, 2720, 1500)
    }
  }
}

function drawFloe(ctx, s) {
  const { x, y, w, h } = s, hurt = 1 - s.hp / s.maxHp
  box(ctx, x, y, w, h, 7, mix('#8fd0f0', '#ffffff', s.flash * 0.7), EDGE, 3)
  box(ctx, x + 2, y + 1, w - 4, 8, 4, '#eefaff')
  line(ctx, [x + 20, y + 20, x + 52, y + 15], '#ffffff90', 4)
  if (hurt > 0) line(ctx, [x + w * 0.6, y, x + w * 0.45, y + h * 0.5, x + w * 0.55, y + h], '#1c4a70', 4)
  if (hurt > 0.45) {
    line(ctx, [x + w * 0.15, y, x + w * 0.3, y + h * 0.6, x + w * 0.2, y + h], '#1c4a70', 4)
    line(ctx, [x + w * 0.9, y + 3, x + w * 0.74, y + h * 0.5, x + w * 0.83, y + h], '#1c4a70', 4)
    line(ctx, [x + w * 0.3, y + h * 0.6, x + w * 0.45, y + h * 0.5, x + w * 0.74, y + h * 0.5], '#1c4a70', 3)
  }
}
