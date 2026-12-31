// IRONFIST: a giant stick man on a dojo roof. Punches, slams, leaps, throws rocks, dashes; phase 3 is angry and red.
import { Game } from '../core/game.js'
import { Boss as Base } from '../core/boss.js'
import { Level as BaseLevel } from '../core/level.js'
import { Combat } from '../core/combat.js'
import { Shot } from '../core/shot.js'
import { Fx } from '../core/fx.js'
import { Sfx } from '../audio.js'
import { Rig, HEAD, HIP, NECK, HAND_F, HAND_B } from '../core/rig.js'
import { Ragdoll } from '../core/ragdoll.js'
import { P, TAU, alpha, circle, clamp, dist, glow, lerpP, line, mix, norm, pick, poly, polar, slit, rnd } from '../core/util.js'

const G = 2600

export class Boss extends Base {
  maxHp = 2000
  w = 68; h = 230
  face = -1
  walk = 0
  fly = false
  rock = false // holding a boulder
  rig = Object.assign(new Rig(), { k: 3.1, width: 8, stiffness: 420, damping: 22 })

  aimPoint() { const p = this.rig.pos; return p.length ? lerpP(p[HIP], p[NECK], 0.5) : P(this.x, this.y - 165) }
  shapes() { return this.rig.shapes(1.6, 0.7) }

  enter() {
    this.x = 1400
    this.y = -400
    this.rig.extra = ctx => this.drawFace(ctx)
  }
  *intro() {
    this.fly = true
    this.vy = 1500
    yield* this.landed()
    this.slamFx(30)
    yield 0.45
    this.rig.handGoal = [P(-90, -330), P(90, -330)]
    Sfx.play('boss_roar')
    Fx.shake(16)
    yield 0.9
    this.rig.handGoal = [null, null]
  }

  update(dt) {
    const r = this.rig
    if (!this.dead) {
      if (!this.fly) this.vx = this.walk
      this.vy += G * dt
      Game.world.move(this, dt)
      this.x = clamp(this.x, 170, 1750)
    }
    r.vx = this.vx
    r.vy = this.vy
    r.grounded = !!this.floor
    r.aim = P(this.face, 0.12)
    r.flash = this.flash
    r.color = this.phase < 3 ? this.color : mix(this.color, '#ff5a2a', 0.5 + 0.4 * Math.sin(this.age * 9))
    r.step(dt, this.x, this.y)
  }

  look() { this.face = this.targetPos(true).x < this.x ? -1 : 1 }

  *attack() {
    this.look()
    const gap = Math.abs(this.targetPos(true).x - this.x)
    let picks = ['stomp', 'leap', 'throwRock']
    if (gap < 330) picks = ['punches', 'slam', 'punches']
    else if (this.phase >= 2) picks.push('dash')
    yield* this[pick(picks)]()
    yield [0.75, 0.5, 0.3][this.phase - 1]
  }

  /** Two to four huge punches, each with a wind-up you can read. */
  *punches() {
    for (let i = 0; i < 1 + this.phase; i++) {
      this.look()
      const t = this.targetPos(true), aim = norm(t.x - this.x, (t.y - this.y + 200) * 0.7), hand = i % 2, hands = this.rig.handGoal
      hands[hand] = P(-aim.x * 95, -220 - aim.y * 95)
      const at = P(aim.x * 215, -200 + aim.y * 215)
      Fx.warnCircle(this.x + at.x, this.y + at.y, 74, 0.42)
      Sfx.play('charge', 0.5, 1.5)
      yield 0.42
      hands[hand] = at
      this.rig.push(aim.x * 500, aim.y * 500)
      Sfx.play('whoosh')
      yield 0.07
      const x = this.x + at.x, y = this.y + at.y
      if (Combat.hitCircle(x, y, 78, 22, 1100, 'enemy', P(this.x, this.y - 200))) {
        Fx.hitstop(0.08)
        Fx.text(x, y, 'CRUSHED', '#ffd24a', 60)
      }
      Fx.shake(8)
      yield 0.16
      hands[hand] = null
    }
    yield 0.15
  }

  /** Both fists over the head, then a floor hit that sends waves both ways. */
  *slam() {
    this.look()
    const f = this.face, x = this.x + f * 120
    this.rig.handGoal = [P(30 * f, -350), P(-10 * f, -350)]
    Sfx.play('warn')
    Fx.warnCircle(x, this.y, 120, 0.7)
    yield 0.7
    this.rig.handGoal = [P(130 * f, -6), P(100 * f, -6)]
    this.rig.crouch = 1
    yield 0.08
    Combat.hitCircle(x, this.y, 125, 28, 1200, 'enemy')
    this.slamFx(22, x)
    this.waves(x)
    yield 0.4
    this.rig.crouch = 0
    this.rig.handGoal = [null, null]
  }
  waves(x) {
    for (const d of [-1, 1]) Shot.spawn(x + d * 60, this.y - 24, d * (620 + this.phase * 90), 0, {
      dmg: 14, knock: 700, r: 24, life: 2.2, walls: false, turn: false, reflect: false, art: drawWave,
    })
  }

  /** Walks at the player, each step shakes the floor. */
  *stomp() {
    this.look()
    this.walk = this.face * (240 + this.phase * 70)
    for (let i = 0; i < 5; i++) {
      yield 0.24
      Fx.shake(5)
      Fx.smoke(this.x, this.y, '#ffffff', 3, 20, 120, 0.25)
      Sfx.play('slam', 0.35, 1.5)
      if (Math.abs(this.targetPos(true).x - this.x) < 200) break
    }
    this.walk = 0
  }

  /** Jumps where the player stands; lands with a bang. */
  *leap() {
    for (let i = 0; i < (this.phase === 3 ? 2 : 1); i++) {
      this.look()
      this.rig.crouch = 1
      yield 0.35
      this.rig.crouch = 0
      const to = clamp(this.targetPos().x, 200, 1720), air = 0.95
      this.fly = true
      this.vx = (to - this.x) / air
      this.vy = -G * air * 0.5
      Sfx.play('jump', 1, 0.5)
      Fx.warnCircle(to, 850, 150, air)
      yield 0.2
      yield* this.landed()
      Combat.hitCircle(this.x, this.y - 30, 155, 30, 1200, 'enemy')
      this.slamFx(26)
      if (this.phase >= 2) this.waves(this.x)
      yield 0.35
    }
  }
  *landed() {
    for (let t = 0; t < 2.5 && !this.floor; t += 0.02) yield 0.02
    this.fly = false
    this.vx = 0
  }
  slamFx(power, x = this.x) {
    Sfx.play('slam')
    Fx.shake(power)
    Fx.ring(x, this.y, 260, '#ffd9a0', 0.4)
    Fx.burst(x, this.y, '#e0a870', 14, { speed: 800, spread: 1.3, size: 8, life: 0.6 })
    Fx.chunks(x, this.y - 10, '#5d4650', 10, 700)
    Fx.smoke(x, this.y, '#ffe6cc', 8, 40, 420)
  }

  /** Rips a rock out of the roof and throws it. Can be parried back. */
  *throwRock() {
    for (let i = 0; i < (this.phase >= 2 ? 2 : 1); i++) {
      this.look()
      const f = this.face, r = this.rig
      r.handGoal = [P(60 * f, 0), P(20 * f, 0)]
      r.crouch = 1
      yield 0.25
      Sfx.play('crumble')
      Fx.chunks(this.x + 50 * f, this.y, '#8a6a5a')
      this.rock = true
      r.crouch = 0
      r.handGoal = [P(28, -350), P(-28, -350)]
      yield 0.55
      this.rock = false
      const from = P(this.x, this.y - 350), to = this.targetPos(), t = clamp(dist(from, to) / 1000, 0.4, 0.9)
      r.handGoal = [P(150 * f, -240), P(130 * f, -220)]
      Shot.spawn(from.x, from.y, (to.x - from.x) / t, (to.y - from.y) / t - 700 * t, {
        dmg: 22, knock: 1000, gravity: 1400, r: 36, color: '#8a6a5a', turn: false, art: (ctx, s) => drawRock(ctx, 0, 0, s.age * 5),
        onEnd: s => { Fx.chunks(s.x, s.y, '#8a6a5a', 18, 600, 18); Fx.shake(9); Sfx.play('crumble') },
      })
      Sfx.play('throw', 1, 0.6)
      yield 0.35
      r.handGoal = [null, null]
    }
  }

  /** Runs through the whole arena, fists first. Jump over it or use a ledge. */
  *dash() {
    this.look()
    const f = this.face, end = f > 0 ? 1740 : 180
    this.rig.handGoal = [P(-60 * f, -190), P(-80 * f, -150)]
    Fx.warnLine(this.x, this.y - 80, end, this.y - 80, 160, 0.6)
    Sfx.play('warn')
    yield 0.6
    this.rig.handGoal = [P(130 * f, -190), P(140 * f, -120)]
    this.walk = f * (1150 + this.phase * 100)
    Sfx.play('whoosh', 1, 0.6)
    const steps = Math.abs(end - this.x) / Math.abs(this.walk) / 0.03
    for (let i = 0; i < steps; i++) {
      yield 0.03
      Combat.hitCircle(this.x + f * 90, this.y - 120, 95, 24, 1200, 'enemy', P(this.x, this.y))
      if (i % 3 === 0) Fx.smoke(this.x, this.y, '#ffffff', 2, 26, 100)
    }
    this.walk = 0
    this.slamFx(18)
    this.rig.handGoal = [null, null]
    yield 0.6
  }

  interrupt() {
    this.walk = 0
    this.fly = this.rock = false
    this.rig.crouch = 0
    this.rig.handGoal = [null, null]
  }
  *phaseIn(phase) {
    yield* this.landed()
    this.rig.handGoal = [P(-110, -300), P(110, -300)]
    yield* super.phaseIn(phase)
    this.rig.handGoal = [null, null]
  }
  *death() {
    for (let i = 0; i < 6; i++) {
      this.rig.push(rnd(-900, 900), -300)
      Combat.explode(this.x + rnd(-90, 90), this.y - 170 + rnd(-90, 90), 70, 0, 'player')
      yield 0.16
    }
    Ragdoll.fromRig(this.rig, -this.face * 700, -900)
    this.hidden = true
    Fx.shake(30)
    yield 1
  }

  draw(ctx) {
    if (this.phase === 3) glow(ctx, this.x, this.y - 150, 300, '#ff4a20', 0.35 + 0.15 * Math.sin(this.age * 9))
    this.rig.draw(ctx)
  }
  drawFace(ctx) {
    const h = this.rig.pos[HEAD], f = this.face, band = '#7a1a1c', eye = ['#ffb040', '#ff7a28', '#ff3a20'][this.phase - 1]
    for (let i = 0; i < 2; i++) {
      const x = h.x - f * 38, y = h.y - 18, t = this.age * 7 + i
      const tail = [x, y, x - f * 30, y + 6 + i * 12 + Math.sin(t) * 7, x - f * 62, y + 16 + i * 16 + Math.sin(t + 1) * 12]
      line(ctx, tail, '#0c0c14', 11)
      line(ctx, tail, band, 6)
    }
    line(ctx, [h.x - 37, h.y - 19, h.x + 37, h.y - 19], '#0c0c14', 17)
    line(ctx, [h.x - 36, h.y - 19, h.x + 36, h.y - 19], band, 11)
    for (const s of [-1, 1]) slit(ctx, h.x + f * 12 + s * 14, h.y + 1, 11, s, eye, this.dead ? 0 : 1)
    line(ctx, [h.x + f * 32, h.y - 10, h.x + f * 22, h.y + 20], '#f0b8a8', 3) // scar
    line(ctx, [h.x - f * 4, h.y + 22, h.x + f * 12, h.y + 18, h.x + f * 26, h.y + 22], '#0c0c14', 4)
    if (this.rock) { const p = this.rig.pos; drawRock(ctx, (p[HAND_F].x + p[HAND_B].x) / 2, (p[HAND_F].y + p[HAND_B].y) / 2 - 36, 0) }
  }
}

function drawWave(ctx, s) {
  const d = Math.sign(s.vx), h = 46 + 10 * Math.sin(s.age * 40)
  glow(ctx, 0, 0, 90, '#ff9a40', 0.8)
  poly(ctx, [-60 * d, 24, -10 * d, 24 - h * 0.6, 22 * d, 24 - h, 28 * d, 24], '#ffc060')
  poly(ctx, [-30 * d, 24, 2 * d, 24 - h * 0.35, 20 * d, 24 - h * 0.6, 22 * d, 24], '#fff0c0')
}
function drawRock(ctx, x, y, angle) {
  const pts = []
  for (let i = 0; i < 9; i++) { const p = polar(angle + i * TAU / 9, 38 + (i * 13 % 5) * 3); pts.push(x + p.x, y + p.y) }
  poly(ctx, pts, '#5d4650', '#0c0c14', 4)
  const a = polar(angle + 1, 14), b = polar(angle + 3.4, 18)
  circle(ctx, x + a.x, y + a.y, 8, '#7a5f68')
  circle(ctx, x + b.x, y + b.y, 6, '#4a3742')
}

/** Rooftop dojo at sunset. Crates and a wooden middle ledge that he can smash. */
export class Level extends BaseLevel {
  skyTop = '#3a2350'
  skyBottom = '#ff9a62'
  solidColor = '#2a1d35'
  accent = '#ffb27a'
  ambient = 'petals'
  spawns = [P(260, 860), P(360, 860), P(460, 860), P(1660, 860)]

  build() {
    this.addSolid(90, 860, 1740, 260)
    this.addSolid(60, 560, 60, 420)
    this.addSolid(1800, 560, 60, 420)
    this.addLedge(230, 660, 330)
    this.addLedge(1360, 660, 330)
    for (let i = 0; i < 3; i++) this.addBreakable(770 + i * 128, 480, 124, 30, 60)
    this.addCrate(640, 860)
    this.addCrate(700, 860)
    this.addCrate(668, 804)
    this.addCrate(1260, 860)
  }
  paintBack(ctx) {
    glow(ctx, 1350, 470, 620, '#ffb070', 0.8)
    circle(ctx, 1350, 470, 160, '#ffe6bd')
    for (let n = 0; n < 4; n++) { // long thin clouds
      ctx.fillStyle = alpha('#ffd0a8', 0.22)
      ctx.beginPath(); ctx.ellipse(300 + n * 480, 330 + (n * 137 % 210), 330, 12 + n * 3, 0, 0, TAU); ctx.fill()
    }
    for (let layer = 0; layer < 3; layer++) {
      const c = mix(this.skyTop, this.skyBottom, 0.62 - layer * 0.2)
      for (let i = 0; i < 20; i++) {
        const x = i * 140 - 420 + layer * 40, top = 900 - 160 - ((i + layer * 37) * 97 % 230) + layer * 100
        ctx.fillStyle = c
        ctx.fillRect(x, top, 121, 900)
        if ((i + layer) % 3 === 0) poly(ctx, [x - 30, top + 4, x - 12, top - 8, x + 60, top - 48, x + 132, top - 8, x + 150, top + 4], c)
        for (let w = 0; w < 4; w++) if ((i * 7 + w * 3 + layer) % 4 === 0) {
          ctx.fillStyle = alpha('#ffcc73', 0.35)
          ctx.fillRect(x + 22 + w % 2 * 48, top + 40 + (w >> 1) * 60, 22, 30)
        }
      }
    }
  }
  drawBack(ctx, time) { // lanterns on a string
    const y = i => 236 + Math.sin(i * 0.78) * 46 + Math.sin(time * 1.3 + i) * 5, pts = []
    for (let i = -2; i < 12; i++) pts.push(130 + i * 208, y(i) - 26)
    line(ctx, pts, '#26142680', 3)
    for (let i = -2; i < 12; i++) {
      const x = 130 + i * 208
      glow(ctx, x, y(i), 80, '#ff8040', 0.7)
      ctx.fillStyle = '#ff7048'
      ctx.beginPath(); ctx.ellipse(x, y(i), 19, 22, 0, 0, TAU); ctx.fill()
      ctx.fillStyle = '#3a1a26'
      ctx.fillRect(x - 9, y(i) - 26, 18, 6)
      ctx.fillRect(x - 9, y(i) + 20, 18, 6)
    }
  }
}
