// AIR BILL: a grumpy attack helicopter over a night train. Strafes, missiles, bombs; later soldiers, a hooked crate
// and a spotlight laser; at the end he burns and rams the train. Comes down to "reload" after every attack.
import { Game } from '../core/game.js'
import { Boss as Base } from '../core/boss.js'
import { Level as BaseLevel } from '../core/level.js'
import { Minion } from '../core/minion.js'
import { Combat } from '../core/combat.js'
import { Shot } from '../core/shot.js'
import { Fx, FONT } from '../core/fx.js'
import { Sfx } from '../audio.js'
import { Rig } from '../core/rig.js'
import { Ragdoll } from '../core/ragdoll.js'
import { P, TAU, alpha, box, circle, clamp, dist, ease, glow, line, mix, norm, pick, poly, rnd, toward } from '../core/util.js'

const ROOF = 860, LOW = 748, EDGE = '#0c0c14'

export class Boss extends Base {
  maxHp = 2100
  w = 200; h = 150
  face = -1
  tilt = 0
  spin = 0          // extra turn, for the death
  rotor = 1         // rotor speed
  dazed = false
  hook = null       // {x, y} of the hanging crate
  beam = null       // {x, y, x2, y2, fire}
  lamp = null       // {x} spot of the searchlight on the roof
  mouth = 0         // 0..1 open
  _px = 0

  get bob() { return this.dead || this.dazed ? 0 : Math.sin(this.age * 3.1) * 9 }
  aimPoint() { return P(this.x, this.y + this.bob) }
  shapes() {
    const y = this.y + this.bob, f = this.face
    return [
      { x: this.x - f * 45, y, x2: this.x + f * 70, y2: y, r: 74 },
      { x: this.x + f * 72, y: y - 28, r: 52, mult: 1.5, part: 'weak' },
      { x: this.x - f * 110, y: y - 12, x2: this.x - f * 245, y2: y - 22, r: 24, mult: 0.7, part: 'tail' },
    ]
  }

  enter() { this.x = 2400; this.y = 260 }
  *intro() {
    Sfx.play('engine')
    yield* this.move(1420, 330, 0.9, ease.out)
    yield* this.move(1330, 560, 0.45)
    this.mouth = 1
    Sfx.play('boss_roar')
    Fx.shake(14)
    Fx.text(this.x, this.y - 190, 'TICKETS, PLEASE!', '#ffd24a', 58)
    yield 0.75
    this.mouth = 0
    // a short burst into the sky, just to show off
    for (let i = 0; i < 6; i++) {
      Shot.spawn(this.x + this.face * 160, this.y + 50, this.face * 900, -500 - i * 60, { dmg: 0, walls: false, reflect: false, color: '#ffd070' })
      Sfx.play('shoot_smg', 0.6)
      yield 0.06
    }
  }

  update(dt) {
    const vx = (this.x - this._px) / dt
    this._px = this.x
    if (Math.abs(vx) < 4000) this.vx += (vx - this.vx) * Math.min(1, dt * 6)
    this.tilt += (clamp(this.vx * 0.00032, -0.28, 0.28) * this.face - this.tilt) * Math.min(1, dt * 8)
    if (this.hidden) return
    const hurt = this.dead ? 3 : this.phase - 1
    if (hurt && Math.random() < dt * (hurt * 9)) Fx.smoke(this.x - this.face * rnd(20, 110), this.y - 40, '#3a3540', 1, 26, 90, 0.5)
    if (hurt > 1 && Math.random() < dt * 30) Fx.burst(this.x - this.face * rnd(-20, 130), this.y - rnd(20, 60), pick(['#ff8a2a', '#ffd040']), 1, { speed: 200, size: 13, g: -500, spread: 0.6 })
  }

  look() { this.face = this.targetPos(true).x < this.x ? -1 : 1 }
  /** Flies there; speed in px/s. */
  *fly(x, y, speed = 900) {
    yield* this.move(x, y, clamp(Math.hypot(x - this.x, y - this.y) / speed, 0.25, 1.3))
  }

  *attack() {
    this._n = (this._n ?? -1) + 1
    const list = [['strafe', 'missiles', 'bombs', 'swoop'], ['soldiers', 'wrecker', 'spotlight', 'missiles', 'strafe'], ['ram', 'bombs', 'spotlight', 'ram', 'wrecker', 'missiles', 'soldiers']][this.phase - 1]
    if (this._phase !== this.phase) { this._phase = this.phase; this._n = 0 }
    let move = list[this._n % list.length]
    if (move === 'soldiers' && this.squad().length >= 3) move = 'strafe'
    yield* this[move]()
    if (move !== 'ram') yield* this.rest([2.5, 2.1, 1.7][this.phase - 1])
  }

  /** Sinks down to the roof to reload: the time for fists. */
  *rest(seconds) {
    this.look()
    const t = this.targetPos(true), x = clamp(t.x + (t.x < this.x ? 170 : -170), 300, 1620)
    yield* this.fly(x, LOW, 750)
    this.look()
    Fx.text(this.x, this.y - 150, pick(['RELOADING...', 'ONE SEC...', 'OUT OF AMMO', 'PHEW']), '#cfe3ff', 36)
    Sfx.play('empty')
    yield seconds
    yield* this.fly(this.x, 480, 700)
  }

  muzzle() { return P(this.x + this.face * 120, this.y + this.bob + 78) }

  /** The gun walks a line of bullets along the roofs. Jump it, block it, or stay behind it. */
  *strafe() {
    for (let pass = 0; pass < (this.phase === 3 ? 2 : 1); pass++) {
      const d = this.x > 960 ? -1 : 1, from = d > 0 ? 120 : 1800, to = d > 0 ? 1800 : 120
      yield* this.fly(d > 0 ? 260 : 1660, 370)
      this.face = d
      Fx.warnLine(from, ROOF - 30, to, ROOF - 30, 70, 0.8)
      Sfx.play('warn')
      yield 0.8
      const time = 2.1
      let shot = 0, t = 0
      const x0 = this.x, x1 = d > 0 ? 1500 : 420
      while (t < time) {
        t += Game.dt
        const k = t / time
        this.x = x0 + (x1 - x0) * ease.io(k)
        if (t > shot) {
          shot += 0.09
          const m = this.muzzle(), a = norm(from + (to - from) * k - m.x, ROOF - m.y)
          Shot.spawn(m.x, m.y, a.x * 1300, a.y * 1300, { dmg: 11, knock: 320, color: '#ffc040', r: 6 })
          Fx.flash(m.x, m.y, 22)
          Sfx.play('shoot_smg', 0.5)
        }
        yield 0
      }
      yield 0.25
    }
  }

  /** Homing missiles: punch or shoot them, or block at the last moment to send them home. */
  *missiles() {
    yield* this.fly(this.x > 960 ? 1500 : 420, 360)
    this.look()
    Sfx.play('warn')
    Fx.text(this.x, this.y - 150, 'FOX TWO!', '#ff9a70', 40)
    this.mouth = 1
    yield 0.5
    const n = 1 + this.phase
    for (let i = 0; i < n; i++) {
      const m = this.muzzle()
      new Missile(m.x - this.face * 90, m.y - 20, { a: -Math.PI / 2 + this.face * (0.3 + i * 0.35), boss: this }).add()
      Sfx.play('missile')
      Fx.smoke(m.x - this.face * 90, m.y - 20, '#ffffff', 4, 24, 160)
      yield 0.38
    }
    this.mouth = 0
    yield 1.3
  }

  /** Flies over and drops bombs; every one has a red circle where it lands. */
  *bombs() {
    const d = this.x > 960 ? -1 : 1
    yield* this.fly(d > 0 ? 200 : 1720, 300)
    this.face = d
    Sfx.play('warn')
    yield 0.35
    const n = 4 + this.phase, x0 = this.x, x1 = d > 0 ? 1720 : 200, time = 2.3
    let t = 0, i = 0
    while (t < time) {
      t += Game.dt
      this.x = x0 + (x1 - x0) * t / time
      if (i < n && t > 0.15 + i * (time - 0.4) / n) {
        i++
        const from = P(this.x, this.y + 90), g = 1500, fall = Math.sqrt(2 * (ROOF - from.y) / g)
        const to = clamp(from.x + d * 90 + rnd(-40, 40), 130, 1790)
        Fx.warnCircle(to, ROOF, 105, fall)
        Shot.spawn(from.x, from.y, (to - from.x) / fall, 0, { dmg: 26, knock: 900, gravity: g, r: 18, explode: 105, reflect: false, art: drawBomb, life: fall + 1 })
        Sfx.play('shoot_grenade', 0.6, 0.7)
      }
      yield 0
    }
    yield 0.3
  }

  /** A low pass along the whole train with the skids out. Jump over him or get up on a rack. */
  *swoop() {
    const d = this.x > 960 ? -1 : 1
    yield* this.fly(d > 0 ? 150 : 1770, 420)
    this.face = d
    yield* this.fly(this.x, ROOF - 75, 700)
    const end = d > 0 ? 1770 : 150
    Fx.warnLine(this.x, ROOF - 75, end, ROOF - 75, 140, 0.8)
    Sfx.play('charge')
    yield 0.8
    Sfx.play('whoosh', 1, 0.5)
    const x0 = this.x, time = 1.5
    let t = 0
    while (t < time) {
      t += Game.dt
      this.x = x0 + (end - x0) * ease.io(t / time)
      Combat.hitCircle(this.x + d * 60, this.y + this.bob + 20, 70, 24, 1000, 'enemy', P(this.x, this.y))
      if (Math.random() < Game.dt * 30) Fx.burst(this.x, ROOF, '#ffd070', 2, { speed: 500, spread: 0.5, size: 5 })
      yield 0
    }
    yield 0.2
  }

  squad() { return Game.world.enemies.filter(e => e instanceof Soldier && !e.gone) }
  /** Stick men on parachutes. At most four at once. */
  *soldiers() {
    const d = this.x > 960 ? -1 : 1
    yield* this.fly(d > 0 ? 450 : 1470, 330)
    Fx.text(this.x, this.y - 150, 'GO GO GO!', '#b8ff80', 44)
    Sfx.play('warn')
    yield 0.4
    const n = Math.min(this.phase === 3 ? 3 : 2, 4 - this.squad().length)
    for (let i = 0; i < n; i++) {
      this.face = d
      new Soldier(this.x, this.y + 110).add()
      Sfx.play('pop')
      yield* this.fly(this.x + d * 330, 330, 700)
    }
  }

  /** Hooks a cargo crate and swings it over the roofs. */
  *wrecker() {
    const d = this.x > 960 ? -1 : 1
    yield* this.fly(d > 0 ? 330 : 1590, 420)
    this.face = d
    this.hook = P(this.x, this.y + 110)
    Sfx.play('web')
    Fx.text(this.x, this.y - 150, 'SPECIAL DELIVERY', '#ffd24a', 40)
    yield 0.35
    Fx.warnLine(this.x, ROOF - 60, d > 0 ? 1800 : 120, ROOF - 60, 120, 0.9)
    Sfx.play('warn')
    // swing back, ready
    yield* this.over(0.9, t => { this.hook.x = this.x - d * 260 * t; this.hook.y = this.y + 110 + (ROOF - 65 - this.y - 110) * t - 80 * t })
    const x0 = this.x, x1 = d > 0 ? 1600 : 320, time = this.phase === 3 ? 1.9 : 2.4
    let t = 0
    Sfx.play('whoosh', 1, 0.5)
    while (t < time) {
      t += Game.dt
      const k = t / time, a = -0.6 + Math.min(1, k * 2.2) * 1.0 + Math.sin(k * 9) * 0.12
      this.x = x0 + (x1 - x0) * ease.io(k)
      this.hook.x = this.x + d * Math.sin(a) * 400
      this.hook.y = Math.min(ROOF - 46, this.y + this.bob + Math.cos(a) * 400)
      if (Combat.hitCircle(this.hook.x, this.hook.y, 56, 26, 1100, 'enemy')) Fx.text(this.hook.x, this.hook.y - 70, 'CLONK', '#ffd24a', 50)
      yield 0
    }
    Fx.chunks(this.hook.x, this.hook.y, '#a8713d', 22, 700, 18)
    Sfx.play('crumble')
    this.hook = null
    yield 0.3
  }

  /** A searchlight follows someone, locks, then burns that spot. Move when it turns red. */
  *spotlight() {
    yield* this.fly(clamp(this.targetPos().x + pick([-450, 450]), 300, 1620), 330)
    for (let i = 0; i < (this.phase === 3 ? 3 : 2); i++) {
      this.lamp = { x: this.x, red: false }
      Sfx.play('laser_charge')
      yield* this.over(1.0, () => {
        const t = this.targetPos()
        this.lamp.x = toward(this.lamp.x, t.x, 620 * Game.dt)
        this.face = this.lamp.x < this.x ? -1 : 1
      })
      this.lamp.red = true
      const x = this.lamp.x, m = this.muzzle(), a = norm(x - m.x, ROOF - m.y), x2 = x + a.x * 60, y2 = ROOF + a.y * 60
      this.beam = { x: m.x, y: m.y, x2, y2, fire: false }
      Fx.warnLine(m.x, m.y, x2, y2, 46, 0.45)
      Sfx.play('warn')
      yield 0.45
      this.beam.fire = true
      Sfx.play('laser_beam')
      Fx.shake(10)
      let t = 0
      while (t < 0.35) {
        t += Game.dt
        const o = this.muzzle()
        this.beam.x = o.x
        this.beam.y = o.y
        Combat.hitLine(o.x, o.y, x2, y2, 44, 28, 700, 'enemy')
        if (Math.random() < Game.dt * 60) Fx.burst(x, ROOF, '#ff7040', 2, { speed: 500, spread: 1.2 })
        yield 0
      }
      this.beam = this.lamp = null
      yield 0.2
    }
  }

  /** Burning and crazy: rams the train, gets stuck and dazed. */
  *ram() {
    const d = this.targetPos().x > 960 ? 1 : -1
    yield* this.fly(d > 0 ? 80 : 1840, 250, 1100)
    this.face = d
    this.mouth = 1
    const tx = clamp(this.targetPos().x, 330, 1590), ty = ROOF - 90
    Fx.warnLine(this.x, this.y, tx, ty, 150, 0.9)
    Fx.warnCircle(tx, ROOF, 190, 1.3)
    Sfx.play('boss_roar', 1, 1.4)
    Fx.text(this.x, this.y - 140, 'END OF THE LINE!', '#ff7050', 46)
    yield* this.move(this.x - d * 60, this.y - 40, 0.9)
    const x0 = this.x, y0 = this.y
    Sfx.play('whoosh', 1, 0.4)
    yield* this.over(0.42, k => {
      this.x = x0 + (tx - x0) * k
      this.y = y0 + (ty - y0) * k
      Combat.hitCircle(this.x + d * 50, this.y, 85, 28, 1000, 'enemy', P(this.x, this.y))
    }, ease.in)
    Combat.explode(tx, ROOF - 20, 190, 28, 'enemy')
    Fx.chunks(tx, ROOF, '#6a5a78', 18, 800, 20)
    Fx.shake(30)
    this.mouth = 0
    this.dazed = true
    this.rotor = 0.15
    Fx.text(this.x, this.y - 130, 'OUCH.', '#ffffff', 52)
    yield 2.8
    this.dazed = false
    this.rotor = 1
    Sfx.play('engine')
    yield* this.fly(this.x, 450, 600)
  }

  interrupt() {
    this.hook = this.beam = this.lamp = null
    this.dazed = false
    this.rotor = 1
    this.mouth = 0
  }
  *phaseIn(phase) {
    yield* this.fly(960, 430, 900)
    this.look()
    this.mouth = 1
    Sfx.play('boss_roar', 1, phase === 3 ? 0.8 : 1.1)
    Fx.shake(22)
    for (let i = 0; i < 4; i++) {
      Combat.explode(this.x + rnd(-130, 130), this.y + rnd(-60, 60), 60, 0, 'player')
      Fx.chunks(this.x, this.y, '#8fa3b8', 5, 600)
      yield 0.18
    }
    Fx.text(this.x, this.y - 135, phase === 2 ? 'BRING IN THE CARGO!' : 'WHO NEEDS A PILOT LICENCE?!', phase === 2 ? '#ffd24a' : '#ff6a40', 52)
    yield 0.8
    this.mouth = 0
  }
  *death() {
    this.mouth = 1
    for (const e of Game.world.enemies) if (e instanceof Missile) e.kill()
    Fx.text(this.x, this.y - 170, 'MAYDAY! MAYDAY!', '#ff6a40', 54)
    const x0 = this.x, y0 = this.y, d = x0 > 960 ? -1 : 1
    let boom = 0
    yield* this.over(1.7, k => {
      this.spin = k * k * 14 * d
      this.x = x0 + d * 260 * Math.sin(k * 7) * (1 - k * 0.4)
      this.y = y0 + (ROOF - 70 - y0) * k * k
      if (k > boom) { boom += 0.13; Combat.explode(this.x + rnd(-110, 110), this.y + rnd(-60, 60), 70, 0, 'player') }
    })
    // the pilot bails out
    const pilot = new Rig()
    pilot.color = '#f2e6c8'
    pilot.step(0.01, this.x, this.y)
    Ragdoll.fromRig(pilot, d * 250, -1500)
    Combat.explode(this.x, this.y, 260, 0, 'player')
    Fx.chunks(this.x, this.y, '#8fa3b8', 30, 1100, 30)
    Fx.chunks(this.x, this.y, '#5a6b82', 20, 900, 40)
    Fx.text(this.x, this.y - 200, 'I WANT A REFUND', '#ffd24a', 50)
    this.hidden = true
    yield 1.1
  }

  drawBack(ctx) {
    if (!this.lamp) return
    const m = this.muzzle(), x = this.lamp.x, c = this.lamp.red ? '#ff4030' : '#fff2b0'
    ctx.globalCompositeOperation = 'lighter'
    poly(ctx, [m.x - 8, m.y, m.x + 8, m.y, x + 85, ROOF, x - 85, ROOF], alpha(c, 0.16))
    ctx.fillStyle = alpha(c, 0.3)
    ctx.beginPath(); ctx.ellipse(x, ROOF, 85, 16, 0, 0, TAU); ctx.fill()
    ctx.globalCompositeOperation = 'source-over'
  }

  draw(ctx) {
    const y = this.y + this.bob, f = this.face, fl = this.flash, burn = this.phase === 3
    const col = c => mix(c, '#ffffff', fl * 0.8)
    const body = col(burn ? '#8a7580' : this.color), dark = col(burn ? '#4d3d4c' : '#54667f'), light = col(burn ? '#b59a9a' : '#bccbdc')
    const look = this.targetPos(true)
    if (burn) glow(ctx, this.x, y, 270, '#ff5020', 0.45 + 0.15 * Math.sin(this.age * 11))
    if (this.hook) {
      const h = this.hook
      line(ctx, [this.x, y + 60, h.x, h.y - 46], EDGE, 9)
      line(ctx, [this.x, y + 60, h.x, h.y - 46], '#d9b46a', 4)
      glow(ctx, h.x, h.y, 100, '#ffb040', 0.5)
      box(ctx, h.x - 52, h.y - 46, 104, 92, 5, '#a8713d', EDGE, 5)
      line(ctx, [h.x - 40, h.y - 34, h.x + 40, h.y + 34], '#7a4e28', 10)
      line(ctx, [h.x + 40, h.y - 34, h.x - 40, h.y + 34], '#7a4e28', 10)
    }
    ctx.save()
    ctx.translate(this.x, y)
    ctx.scale(f, 1)
    ctx.rotate(this.tilt + this.spin + (this.dazed ? 0.16 + Math.sin(this.age * 5) * 0.03 : 0))
    const t = this.age * 38 * this.rotor
    // tail boom, fin, tail rotor
    poly(ctx, [-70, -40, -268, -34, -272, -8, -70, 24], dark, EDGE, 5)
    poly(ctx, [-236, -28, -288, -100, -256, -102, -212, -32], body, EDGE, 5)
    poly(ctx, [-226, -10, -262, 26, -236, 28, -198, -8], dark, EDGE, 4)
    for (let i = 0; i < 2; i++) { const a = t * 0.7 + i * Math.PI / 2; line(ctx, [-268 - Math.cos(a) * 44, -58 - Math.sin(a) * 44, -268 + Math.cos(a) * 44, -58 + Math.sin(a) * 44], EDGE, 9) }
    circle(ctx, -268, -58, 9, light)
    // skids
    line(ctx, [-50, 60, -68, 108], EDGE, 13)
    line(ctx, [60, 60, 82, 108], EDGE, 13)
    line(ctx, [-110, 108, 112, 108, 138, 92], EDGE, 17)
    line(ctx, [-110, 108, 112, 108, 138, 92], '#8d93a3', 8)
    // fuselage
    ctx.beginPath()
    ctx.moveTo(-95, -52)
    ctx.bezierCurveTo(-50, -92, 60, -92, 110, -62)
    ctx.bezierCurveTo(158, -36, 182, 0, 158, 40)
    ctx.bezierCurveTo(130, 82, -40, 86, -90, 50)
    ctx.bezierCurveTo(-118, 30, -122, -26, -95, -52)
    ctx.fillStyle = body
    ctx.fill()
    ctx.strokeStyle = EDGE
    ctx.lineWidth = 6
    ctx.stroke()
    line(ctx, [-96, 40, -40, 64, 70, 66, 130, 52], dark, 14)
    line(ctx, [-70, -62, -20, -74, 30, -74], light, 9)
    // cockpit with the pilot
    ctx.beginPath()
    ctx.moveTo(18, -6)
    ctx.bezierCurveTo(10, -74, 70, -86, 108, -60)
    ctx.bezierCurveTo(132, -44, 146, -24, 148, -6)
    ctx.closePath()
    ctx.fillStyle = '#1d3350'
    ctx.fill()
    const scare = this.dazed || this.dead
    line(ctx, [62, -6, 66, -26], EDGE, 11)
    line(ctx, [62, -6, 66, -26], '#f2e6c8', 6)
    line(ctx, [65, -22, 84, -14 + Math.sin(this.age * 8) * 4, 94, -22], '#f2e6c8', 6)
    circle(ctx, 66, -40, 18, EDGE)
    circle(ctx, 66, -40, 15, '#f2e6c8')
    poly(ctx, [48, -47, 52, -61, 74, -63, 82, -50, 94, -47], '#3b4a2e', EDGE, 3)
    for (const x of [63, 76]) { circle(ctx, x, -42, 6, EDGE); circle(ctx, x, -42, 4, scare ? '#ffffff' : '#8fe8ff') }
    if (scare) circle(ctx, 70, -30, 5, EDGE)
    else line(ctx, [66, -31, 76, -31], EDGE, 3)
    ctx.beginPath()
    ctx.moveTo(18, -6)
    ctx.bezierCurveTo(10, -74, 70, -86, 108, -60)
    ctx.bezierCurveTo(132, -44, 146, -24, 148, -6)
    ctx.closePath()
    ctx.fillStyle = alpha('#9ad8ff', 0.16)
    ctx.fill()
    ctx.stroke()
    line(ctx, [36, -52, 58, -68], alpha('#ffffff', 0.7), 6)
    // face: two eyes on the hull that follow the player, a shark mouth
    const dx = (look.x - this.x) * f, dy = look.y - y, n = norm(dx, dy), blink = this.age % 3.3 < 0.12
    for (const [ex, ey, r] of [[-48, -20, 27], [2, -18, 31]]) {
      circle(ctx, ex, ey, r + 5, EDGE)
      circle(ctx, ex, ey, r, burn ? '#fff0c0' : '#ffffff')
      if (this.dazed || this.dead) {
        const s = []
        for (let i = 0; i < 26; i++) { const a = i * 0.6 + this.age * 8, q = i * r / 30; s.push(ex + Math.cos(a) * q, ey + Math.sin(a) * q) }
        line(ctx, s, EDGE, 4)
      } else if (blink) box(ctx, ex - r, ey - r, r * 2, r * 2, r, dark)
      else {
        circle(ctx, ex + n.x * r * 0.42, ey + n.y * r * 0.42, burn ? r * 0.26 : r * 0.42, burn ? '#c01818' : '#1a1024')
        circle(ctx, ex + n.x * r * 0.42 - 4, ey + n.y * r * 0.42 - 4, 4, '#ffffff')
      }
    }
    const angry = 6 + this.phase * 5
    line(ctx, [-80, -58 - angry * 0.4, -30, -52 + angry], EDGE, 13)
    line(ctx, [-18, -52 + angry, 36, -60 - angry * 0.4], EDGE, 13)
    const open = 10 + this.mouth * 20 + (burn ? Math.abs(Math.sin(this.age * 9)) * 9 : 0)
    poly(ctx, [-20, 24, 40, 30, 110, 20, 162, 14, 150, 42 + open * 0.4, 90, 42 + open, 20, 42 + open * 0.6], '#4a0f1c', EDGE, 5)
    for (let i = 0; i < 7; i++) {
      const x = -6 + i * 24, top = 26 + Math.sin(i * 0.5) * 3 - (i > 4 ? (i - 4) * 4 : 0)
      poly(ctx, [x, top, x + 11, top + 13, x + 21, top], '#f4f1e6', EDGE, 2)
      if (i < 6) poly(ctx, [x + 8, 40 + open * 0.75, x + 17, 27 + open * 0.75, x + 27, 40 + open * 0.7], '#f4f1e6', EDGE, 2)
    }
    // gun, lamp
    box(ctx, 70, 66, 46, 22, 8, '#3a4152', EDGE, 4)
    line(ctx, [112, 74, 148, 78], EDGE, 9)
    line(ctx, [112, 82, 148, 86], EDGE, 9)
    // tail lettering and lights
    ctx.fillStyle = '#ffd24a'
    ctx.save()
    ctx.translate(-168, -10)
    ctx.scale(f, 1)
    ctx.font = `900 26px ${FONT}`
    ctx.textAlign = 'center'
    ctx.fillText('BILL', 0, 0)
    ctx.restore()
    if (this.age % 1 < 0.5) glow(ctx, -282, -102, 40, '#ff3030')
    if (burn) { // bandage and soot
      line(ctx, [-66, -74, -22, -52], '#f4efe0', 16)
      line(ctx, [-52, -52, -36, -76], '#f4efe0', 16)
      for (const [x, yy, r] of [[-88, 18, 16], [118, -30, 10], [-160, -30, 12]]) circle(ctx, x, yy, r, alpha('#140d14', 0.55))
    } else if (this.phase === 2) line(ctx, [-100, 0, -76, 8, -88, 22, -64, 34], EDGE, 4)
    // main rotor: a blur and two blades
    box(ctx, -12, -106, 24, 34, 6, dark, EDGE, 4)
    ctx.fillStyle = alpha('#dce8ff', 0.16 * this.rotor)
    ctx.beginPath(); ctx.ellipse(0, -112, 250, 18, 0, 0, TAU); ctx.fill()
    const a = Math.cos(t * 0.55) * 246, b = Math.cos(t * 0.55 + Math.PI / 2) * 246
    line(ctx, [-b, -112, b, -112], alpha('#202636', 0.45), 8)
    line(ctx, [-a, -112 - Math.sin(t) * 3, a, -112 + Math.sin(t) * 3], EDGE, 11)
    circle(ctx, 0, -112, 13, light)
    circle(ctx, 0, -112, 5, EDGE)
    ctx.restore()
    if (this.beam?.fire) {
      const b2 = this.beam
      ctx.globalCompositeOperation = 'lighter'
      line(ctx, [b2.x, b2.y, b2.x2, b2.y2], alpha('#ff3020', 0.5), 52 + rnd(8))
      line(ctx, [b2.x, b2.y, b2.x2, b2.y2], '#ffd0a0', 20)
      ctx.globalCompositeOperation = 'source-over'
      glow(ctx, b2.x, b2.y, 80, '#ff6030')
      glow(ctx, b2.x2, b2.y2, 130, '#ff6030')
    }
    if (this.dazed) for (let i = 0; i < 3; i++) {
      const q = this.age * 4 + i * TAU / 3
      star(ctx, this.x + Math.cos(q) * 100, y - 120 + Math.sin(q) * 24, 15)
    }
  }
}

function star(ctx, x, y, r) {
  const pts = []
  for (let i = 0; i < 10; i++) { const a = i * TAU / 10, q = i % 2 ? r * 0.45 : r; pts.push(x + Math.cos(a) * q, y + Math.sin(a) * q) }
  poly(ctx, pts, '#ffe14a', EDGE, 3)
}
function drawBomb(ctx) { // flies pointing +x
  poly(ctx, [-30, -16, -14, -6, -14, 6, -30, 16], '#e8483f', EDGE, 3)
  ctx.fillStyle = '#2b3040'
  ctx.strokeStyle = EDGE
  ctx.lineWidth = 4
  ctx.beginPath(); ctx.ellipse(2, 0, 24, 15, 0, 0, TAU); ctx.fill(); ctx.stroke()
  circle(ctx, 8, -5, 4, '#8b93a8')
  glow(ctx, 0, 0, 40, '#ff5030', 0.6)
}

/** Slow homing rocket with a grin. Break it, or block just before it hits to send it back. */
class Missile extends Minion {
  w = 34; h = 34
  hp = 8
  gravity = 0
  ghost = true
  contact = 0
  life = 7
  color = '#ff8a3a'
  back = false

  shapes() { return this.back ? [] : [{ x: this.x, y: this.y, r: 22 }] }
  aimPoint() { return P(this.x, this.y) }
  update(dt) {
    let to
    if (this.back) to = this.boss.aimPoint()
    else {
      let best = 1e9
      to = null
      for (const f of Game.world.players()) { const c = f.center(), d = dist(c, this); if (d < best) { best = d; to = c } }
      if (this.age < 0.45 || this.age > 4.5) to = null
    }
    if (to) {
      const want = Math.atan2(to.y - this.y, to.x - this.x), d = Math.atan2(Math.sin(want - this.a), Math.cos(want - this.a))
      this.a += clamp(d, -1, 1) * (this.back ? 9 : 2.1) * dt
    }
    const v = this.back ? 1100 : this.age < 0.45 ? 260 : 390
    this.vx = Math.cos(this.a) * v
    this.vy = Math.sin(this.a) * v
    if (Math.random() < dt * 30) Fx.smoke(this.x - Math.cos(this.a) * 26, this.y - Math.sin(this.a) * 26, '#c8c4d0', 1, 12, 30)
    if (this.back) {
      if (dist(this, this.boss.aimPoint()) < 90) { this.boss.takeHit(70); this.boom(0) }
      return
    }
    for (const f of Game.world.players()) if (dist(f.center(), this) < 44) {
      if (f.parrying(this.x, this.y)) {
        f.takeHit(0, 0, 0, this.x, this.y)
        this.back = true
        this.age = 0
        this.a = Math.atan2(this.boss.y - this.y, this.boss.x - this.x)
      } else this.boom(20)
      return
    }
    if (this.y > ROOF - 12 || this.x < -200 || this.x > 2120) this.boom(20)
  }
  boom(dmg) {
    if (this.gone) return
    this.gone = true
    Combat.explode(this.x, this.y, 80, dmg, 'enemy')
  }
  draw(ctx) {
    ctx.save()
    ctx.translate(this.x, this.y)
    ctx.rotate(this.a)
    glow(ctx, -34, 0, rnd(34, 46), '#ff9a3a')
    poly(ctx, [-28, -20, -10, -10, -10, 10, -28, 20], '#e8483f', EDGE, 3)
    box(ctx, -24, -11, 44, 22, 8, this.back ? '#7fd6ff' : mix('#d8dde6', '#ffffff', this.flash), EDGE, 4)
    poly(ctx, [18, -11, 36, 0, 18, 11], '#e8483f', EDGE, 3)
    circle(ctx, 9, -3, 4, EDGE)
    line(ctx, [2, -10, 14, -6], EDGE, 3)
    line(ctx, [0, 5, 7, 7, 13, 4], EDGE, 2.5)
    ctx.restore()
  }
}

/** A stick soldier: floats down, walks up to a player and hits with a wind-up. */
class Soldier extends Minion {
  w = 30; h = 80
  hp = 27
  contact = 0
  color = '#6f9a4a'
  life = 30
  chute = true
  wind = 0
  cool = 1

  constructor(x, y) {
    super(x, y)
    this.rig = Object.assign(new Rig(), { color: this.color, width: 8 })
  }
  update(dt) {
    if (this.chute) {
      this.vy = Math.min(this.vy, 230)
      if (this.floor) this.chute = false
    }
    let foe = null, best = 1e9
    for (const f of Game.world.players()) { const d = dist(f, this); if (d < best) { best = d; foe = f } }
    const dx = foe ? foe.x - this.x : 0, r = this.rig
    this.cool -= dt
    if (this.wind > 0) {
      this.vx = toward(this.vx, 0, 2000 * dt)
      if ((this.wind -= dt) <= 0) {
        r.punch(norm(this.face, 0))
        Combat.hitCircle(this.x + this.face * 48, this.y - 55, 34, 13, 500, 'enemy', P(this.x, this.y - 55))
        Sfx.play('swing', 0.6)
        this.cool = 1.3
      }
    } else {
      this.face = dx < 0 ? -1 : 1
      this.vx = toward(this.vx, Math.abs(dx) > 55 ? this.face * (this.chute ? 80 : 190) : 0, 900 * dt)
      // hop over the gaps between wagons and up to whoever stands higher
      if (this.floor && (Game.world.groundY(this.x + this.face * 50, this.y - 20, 300) === null || foe && foe.y < this.y - 100 && Math.abs(dx) < 250)) this.vy = -900
      if (foe && !this.chute && this.cool <= 0 && best < 75) { this.wind = 0.45; Sfx.play('charge', 0.3, 1.8) }
    }
    r.vx = this.vx
    r.vy = this.vy
    r.grounded = !!this.floor
    r.aim = P(this.face || 1, 0)
    r.handGoal[0] = this.wind > 0 ? P(-this.face * 34, -66) : null
    r.flash = this.flash
    r.step(dt, this.x, this.y)
  }
  aimPoint() { return P(this.x, this.y - 50) }
  shapes() { return [{ x: this.x, y: this.y - 18, x2: this.x, y2: this.y - 60, r: 18 }, { x: this.x, y: this.y - 80, r: 17, mult: 1.6, part: 'head' }] }
  draw(ctx) {
    if (this.chute) {
      const x = this.x, y = this.y - 175, s = Math.sin(this.age * 4) * 8
      for (const k of [-55, 0, 55]) line(ctx, [x + k + s, y + 16, x, this.y - 66], '#e8e4d880', 2)
      ctx.fillStyle = '#c8553d'
      ctx.strokeStyle = EDGE
      ctx.lineWidth = 4
      ctx.beginPath(); ctx.ellipse(x + s, y + 18, 66, 46, 0, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.stroke()
    }
    this.rig.draw(ctx)
    const h = this.rig.pos[2]
    if (!h) return
    ctx.fillStyle = '#3b4a2e'
    ctx.strokeStyle = EDGE
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.ellipse(h.x, h.y - 6, 16, 13, 0, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.stroke()
    for (const s of [3, 10]) circle(ctx, h.x + (this.face || 1) * s - 1, h.y, 2.6, EDGE)
    if (this.wind > 0) { ctx.fillStyle = '#ff4030'; ctx.font = `900 30px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('!', h.x, h.y - 28) }
  }
}

const WAGONS = [[-400, 620], [660, 1260], [1300, 2320]]
const SPEED = 1150 // how fast the train goes past things

/** Roofs of a night train. Signal signs and tunnels come by: crouch, or jump the signs. They hit him too. */
export class Level extends BaseLevel {
  skyTop = '#141a3c'
  skyBottom = '#b4586a'
  solidColor = '#33304e'
  accent = '#ffb98a'
  spawns = [P(230, ROOF), P(340, ROOF), P(450, ROOF), P(1700, ROOF)]
  dropX = [200, 1720]
  hazard = null
  _next = 9
  _count = 0

  build() {
    WAGONS.forEach(([a, b], i) => this.addSolid(a, ROOF, b - a, 190, { art: (ctx, s) => this.wagon(ctx, s, i) }))
    for (const x of [-40, 1900]) this.addSolid(x, -300, 60, ROOF + 300, { art: () => {} })
    for (const x of [200, 1430]) this.addLedge(x, 700, 290, 20, { art: rack })
    this.addCrate(820, ROOF)
    this.addCrate(880, ROOF)
    this.addCrate(850, ROOF - 58)
    this.addCrate(1120, ROOF)
  }

  /** A fall between two wagons bounces off the coupling instead of killing. */
  bounce() {
    for (const f of this.world.players()) {
      if (f.y < ROOF + 30 || f.vy < 0) continue
      const hurt = !(this.time < f._bounced + 0.5)
      if (hurt) {
        f._bounced = this.time
        f.takeHit(12, 0, 0, f.x, f.y + 40)
        Sfx.play('boing')
        Fx.burst(f.x, f.y, '#ffd070', 16, { speed: 600, spread: 1.4 })
        Fx.text(f.x, ROOF - 110, 'BOING!', '#ffd24a', 40)
      }
      if (f.dead) continue
      // up and off to one side, so the way down ends on a roof
      f.vy = -1100
      f.vx = (f.input.move || Math.sign(f.vx) || 1) * 280
      f._wallLock = 0.3
    }
  }

  update(dt) {
    this.bounce()
    const boss = this.world.boss, h = this.hazard
    if (!h) {
      if (!boss?.fighting || boss.dead || (this._next -= dt) > 0) return
      const tunnel = boss.phase > 1 && this._count++ % 2 === 1
      this.hazard = { x: 2500, w: tunnel ? 560 : 46, top: tunnel ? 300 : 726, bottom: 800, tunnel, wait: 1.3, hit: new Set() }
      Sfx.play('bell')
      Fx.warnLine(1900, 763, 20, 763, 74, 1.3)
      return
    }
    if ((h.wait -= dt) > 0) return
    h.x -= SPEED * dt
    for (const f of this.world.players()) {
      if (h.hit.has(f) || f.x + 15 < h.x || f.x - 15 > h.x + h.w || f.y - 88 > h.bottom || f.y < h.top) continue
      if (f.rig.crouch > 0) continue // ducked under it
      if (f.takeHit(20, -900, -350, f.x + 60, f.y - 50)) h.hit.add(f)
    }
    if (boss && !boss.hidden && !h.hit.has(boss) && boss.x > h.x && boss.x < h.x + h.w && boss.y + 100 > h.top && boss.y - 100 < h.bottom && boss.takeHit(60)) {
      h.hit.add(boss)
      Fx.text(boss.x, boss.y - 130, 'BONK!', '#ffd24a', 70)
      Fx.shake(18)
      Sfx.play('slam')
    }
    if (h.x + h.w < -500) {
      this.hazard = null
      this._next = rnd(9, 13)
    }
  }

  wagon(ctx, s, i) {
    const { x, y, w } = s, c = ['#3d3358', '#2f4258', '#4a2f45'][i]
    box(ctx, x, y, w, 30, 10, mix(c, '#ffffff', 0.12), EDGE, 4)
    box(ctx, x + 8, y + 28, w - 16, 150, 6, c, EDGE, 4)
    ctx.fillStyle = this.accent
    ctx.fillRect(x + 4, y + 2, w - 8, 5)
    ctx.fillStyle = alpha('#000000', 0.22)
    ctx.fillRect(x + 10, y + 130, w - 20, 46)
    for (let wx = Math.max(x + 40, -240); wx < Math.min(x + w - 80, 2160); wx += 120) {
      box(ctx, wx, y + 56, 64, 52, 8, (wx * 7 + i) % 5 < 3 ? '#ffd58a' : '#232038', EDGE, 4)
      if ((wx * 3) % 7 < 2) { circle(ctx, wx + 32, y + 84, 9, '#3a2438'); line(ctx, [wx + 32, y + 92, wx + 32, y + 106], '#3a2438', 7) }
    }
    const turn = this.time * 24
    for (const wx of [x + 90, x + 170, x + w - 170, x + w - 90]) {
      if (wx < -300 || wx > 2220) continue
      circle(ctx, wx, y + 192, 30, EDGE)
      circle(ctx, wx, y + 192, 22, '#56566e')
      line(ctx, [wx - Math.cos(turn) * 20, y + 192 - Math.sin(turn) * 20, wx + Math.cos(turn) * 20, y + 192 + Math.sin(turn) * 20], EDGE, 6)
    }
    if (i) coupling(ctx, x - 40, y + 34)
  }

  paintBack(ctx) {
    ctx.fillStyle = '#ffffff'
    for (let i = 0; i < 90; i++) { ctx.globalAlpha = 0.2 + (i % 5) * 0.14; circle(ctx, (i * 397) % 2720 - 400, (i * 173) % 520 - 180, 1.5 + i % 3, '#ffffff') }
    ctx.globalAlpha = 1
    glow(ctx, 520, 250, 380, '#ffc9a0', 0.65)
    circle(ctx, 520, 250, 105, '#ffeed2')
    for (const [x, y, r] of [[488, 228, 22], [556, 270, 15], [520, 296, 9]]) circle(ctx, x, y, r, '#f0d8c0')
    ctx.fillStyle = mix(this.skyTop, this.skyBottom, 0.55)
    ctx.beginPath()
    ctx.moveTo(-400, 1300)
    for (let x = -400; x <= 2320; x += 170) ctx.lineTo(x, 640 - ((x + 400) * 37 % 211))
    ctx.lineTo(2320, 1300)
    ctx.fill()
  }

  /** A row of things that scroll left and wrap around. */
  row(time, speed, gap, fn) {
    const span = Math.ceil(2720 / gap) * gap
    for (let i = 0; i < span / gap; i++) fn(((i * gap - time * speed) % span + span) % span - 400, i)
  }

  drawBack(ctx, time) {
    const far = '#43305c', near = '#2b2244'
    this.row(time, 90, 340, (x, i) => {
      const h = 150 + i * 83 % 120
      poly(ctx, [x - 260, 1100, x - 120, 900 - h * 0.7, x, 900 - h, x + 140, 900 - h * 0.6, x + 260, 1100], far)
    })
    this.row(time, 330, 190, (x, i) => { // pine trees
      const h = 110 + i * 61 % 90, y = 990
      poly(ctx, [x - 46, y, x, y - h, x + 46, y], near)
      poly(ctx, [x + 30, y, x + 74, y - h * 0.65, x + 118, y], near)
      if (i % 5 === 2) { box(ctx, x + 40, y - 90, 90, 90, 2, near); box(ctx, x + 68, y - 66, 22, 24, 2, '#ffc070') }
    })
    ctx.fillStyle = '#1c1730'
    ctx.fillRect(-400, 975, 2720, 330)
    this.row(time, 800, 680, x => { // telegraph poles with wires
      line(ctx, [x, 1000, x, 520], '#1c1730', 14)
      line(ctx, [x - 40, 540, x + 40, 540], '#1c1730', 10)
      line(ctx, [x + 40, 540, x + 340, 592, x + 640, 540], '#1c173090', 3)
    })
    ctx.fillStyle = '#4a4266'
    ctx.fillRect(-400, 1082, 2720, 9)
    this.row(time, SPEED, 110, x => { ctx.fillStyle = '#2e2846'; ctx.fillRect(x, 1094, 56, 16) })
    this.row(time, 1500, 390, (x, i) => line(ctx, [x, 330 + i * 137 % 640, x + 130, 330 + i * 137 % 640], '#ffffff14', 4))
  }

  drawFront(ctx, time) {
    this.row(time, 2100, 910, (x, i) => line(ctx, [x, 200 + i * 331 % 800, x + 200, 200 + i * 331 % 800], '#ffffff22', 3))
    const h = this.hazard
    if (!h) return
    if (h.wait > 0) { // big sign at the right edge before it comes
      const c = Game.arena.cam, x = Math.min(1810, c.x + 960 / c.zoom - 90), y = 763
      if (h.wait * 6 % 1 > 0.25) {
        poly(ctx, [x, y - 90, x + 62, y + 16, x - 62, y + 16], '#ffd23a', EDGE, 6)
        ctx.fillStyle = EDGE
        ctx.textAlign = 'center'
        ctx.font = `900 62px ${FONT}`
        ctx.fillText('!', x, y + 4)
        ctx.font = `900 40px ${FONT}`
        ctx.strokeStyle = EDGE
        ctx.lineWidth = 8
        ctx.strokeText(h.tunnel ? 'TUNNEL: DUCK!' : 'DUCK OR JUMP!', x - 110, y - 116)
        ctx.fillStyle = '#ffd23a'
        ctx.fillText(h.tunnel ? 'TUNNEL: DUCK!' : 'DUCK OR JUMP!', x - 110, y - 116)
      }
      return
    }
    const { x, w, top, bottom } = h
    if (h.tunnel) {
      ctx.fillStyle = alpha('#060410', 0.35)
      ctx.fillRect(x, -300, w, bottom + 300)
      box(ctx, x, top, w, bottom - top, 14, '#4a3a4c', EDGE, 7)
      for (let r = 0; r < 8; r++) for (let c = 0; c < 6; c++) box(ctx, x + 8 + c * 90 + (r % 2) * 30, top + 8 + r * 56, 76, 44, 5, (r + c) % 3 ? '#5c4658' : '#6a5060')
      box(ctx, x - 16, bottom - 42, w + 32, 42, 8, '#8a6a70', EDGE, 6)
      for (let c = 0; c < w; c += 80) poly(ctx, [x + c, bottom - 36, x + c + 30, bottom - 36, x + c + 8, bottom - 8, x + c - 22, bottom - 8], '#ffd23a')
    } else {
      line(ctx, [x + 100, 1000, x + 100, 400, x + 20, 400, x + 20, top], EDGE, 22)
      line(ctx, [x + 100, 1000, x + 100, 400, x + 20, 400, x + 20, top], '#8d93a3', 12)
      box(ctx, x - 6, top, w + 12, bottom - top, 10, '#ffd23a', EDGE, 6)
      for (let k = 0; k < 3; k++) line(ctx, [x + 2, top + 14 + k * 24, x + w - 2, top + 30 + k * 24], EDGE, 8)
      glow(ctx, x + 20, top - 14, 60, '#ff3030')
      circle(ctx, x + 20, top - 14, 10, '#ff5040')
    }
  }
}

function coupling(ctx, x, y) { // a sprung rubber buffer across the gap: you bounce off it
  line(ctx, [x, y + 66, x + 40, y + 66], EDGE, 16)
  line(ctx, [x + 20, y + 14, x + 8, y + 24, x + 32, y + 36, x + 8, y + 48, x + 32, y + 58, x + 20, y + 66], EDGE, 10)
  line(ctx, [x + 20, y + 14, x + 8, y + 24, x + 32, y + 36, x + 8, y + 48, x + 32, y + 58, x + 20, y + 66], '#c9d2e0', 4)
  glow(ctx, x + 20, y + 6, 46, '#ffb040', 0.7)
  box(ctx, x + 1, y, 38, 18, 8, '#ffd23a', EDGE, 4)
}

function rack(ctx, s) { // a steel luggage rack on the roof
  const { x, y, w } = s
  for (const px of [x + 24, x + w - 24]) {
    line(ctx, [px, y + 10, px, ROOF], EDGE, 14)
    line(ctx, [px, y + 10, px, ROOF], '#6b6488', 6)
  }
  line(ctx, [x + 24, y + 30, x + w / 2, y + 62, x + w - 24, y + 30], '#4c4668', 7)
  box(ctx, x, y, w, 22, 6, '#6b6488', EDGE, 4)
  ctx.fillStyle = '#ffb98a'
  ctx.fillRect(x + 3, y + 2, w - 6, 5)
}
