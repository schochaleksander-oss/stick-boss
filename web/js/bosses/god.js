// STICK GOD: huge, vain, radiant. 1 arsenal and hand of light, 2 takes the temple apart,
// 3 copies the other bosses, 4 loses the crown and fights small and furious. In the end he gets erased.
import { Game } from '../core/game.js'
import { Boss as Base } from '../core/boss.js'
import { Level as BaseLevel } from '../core/level.js'
import { Combat } from '../core/combat.js'
import { Shot } from '../core/shot.js'
import { Minion } from '../core/minion.js'
import { Fx, FONT } from '../core/fx.js'
import { Sfx } from '../audio.js'
import { Weapons } from '../weapons.js'
import { Rig, HEAD, NECK, HIP } from '../core/rig.js'
import { P, TAU, alpha, box, circle, clamp, dist, ease, glow, lerp, line, mix, norm, pick, poly, polar, rnd, toward } from '../core/util.js'

const FLOOR = 860, G = 2400, GOLD = '#ffd35a', EDGE = '#0c0c14', BIG = 2.6, SMALL = 1.5
const GUNS = [ // [id, shots in a burst]
  ['pistol', 3], ['smg', 6], ['shotgun', 1], ['rifle', 3], ['sniper', 1], ['rocket', 1], ['grenade', 2],
  ['laser', 1], ['ice', 3], ['bow', 2], ['saw', 1], ['lightning', 1], ['boomerang', 1],
]
const soft = id => Math.min(1, 26 / Weapons.DATA[id].dmg) // no gun of his takes more than 26 in one hit

export class Boss extends Base {
  maxHp = 2800
  phaseAt = [0.74, 0.48, 0.22]
  w = 50; h = 130
  face = -1
  walk = 0
  bob = 0
  small = false
  crownOn = true
  crown = null      // the lost crown {x, y, vx, vy, rot}
  band = false      // copying Big Stick
  orbit = []        // [{id, hot}]
  hand = null       // the giant hand of light {x, y, angle, a, s, point}
  beam = null       // {x, y, x2, warm}
  pencil = null
  lean = 0          // whole body tilt while raging
  words = ''; wordsT = 0
  _blink = 2; _last = ''
  rig = Object.assign(new Rig(), { k: BIG, width: 8, stiffness: 300, damping: 20 })

  get cy() { return this.y + this.bob }
  aimPoint() { return P(this.x, this.cy - 40 * this.rig.k) }
  shapes() {
    const k = this.rig.k, y = this.cy
    return [{ x: this.x, y: y - 42 * k, x2: this.x, y2: y - 66 * k, r: 14 * k }, { x: this.x, y: y - 84 * k, r: 17 * k, mult: 1.5, part: 'head' }, ...this.rig.limbShapes(7 * k, 0.7)]
  }
  say(words, secs = 1.6) { this.words = words; this.wordsT = secs }

  enter() {
    this.x = 1300
    this.y = -420
    this.color = '#fff0b0'
    this.rig.extra = ctx => this.drawFace(ctx)
  }
  *intro() {
    this.hands(-170, -190, 170, -190)
    Sfx.play('bell', 1, 0.6)
    yield* this.move(1300, 760, 1.3, ease.out)
    Fx.ring(this.x, this.y - 130, 420, GOLD, 0.7)
    Fx.shake(14)
    Sfx.play('boss_roar', 1, 1.3)
    this.say('BEHOLD... ME!', 1.4)
    this.orbit = ['sword', 'rocket', 'bow', 'hammer', 'laser', 'spear'].map(id => ({ id, hot: 0 }))
    yield 0.9
    this.orbit = []
    this.hands()
  }

  hands(ax, ay, bx, by) { // targets from the feet, facing right = +x
    const f = this.face, s = this.rig.k / BIG
    this.rig.handGoal = [ax === undefined ? null : P(ax * f * s, ay * s), bx === undefined ? null : P(bx * f * s, by * s)]
  }
  look() { this.face = this.targetPos(true).x < this.x ? -1 : 1 }

  update(dt) {
    const r = this.rig
    this.wordsT -= dt
    if ((this._blink -= dt) < -0.14) this._blink = rnd(1.5, 4)
    if (this.small && !this.dead) {
      this.vx = toward(this.vx, this.walk, 3000 * dt)
      this.vy += G * dt
      Game.world.move(this, dt)
      this.x = clamp(this.x, 120, 1800)
      if (this.y > 1150) { // never lost in a gap
        this.x = 960; this.y = 300; this.vy = 0
        Fx.ring(this.x, this.y, 200, GOLD)
        Sfx.play('teleport')
      }
    }
    this.bob = this.small || this.dead ? 0 : Math.sin(this.age * 1.9) * 10
    r.vx = this.vx
    r.vy = this.small ? this.vy : 0
    r.grounded = this.small && !!this.floor
    r.aim = P(this.face, 0.1)
    r.flash = this.flash
    r.color = this.small ? mix('#fff0b0', '#ff5a3a', 0.45 + 0.25 * Math.sin(this.age * 11)) : this.color
    r.step(dt, this.x, this.cy)
    const c = this.crown
    if (c && !c.rest) {
      c.vy += 1500 * dt
      c.x = clamp(c.x + c.vx * dt, 100, 1820)
      c.y += c.vy * dt
      c.rot += c.vx * 0.012 * dt
      const g = Game.world.groundY(c.x, c.y - 40, 60)
      if (c.vy > 0 && g !== null && c.y >= g - 18) {
        c.y = g - 18
        if (c.vy < 160) c.rest = true
        else { Sfx.play('tink', 1, 0.7); c.vy *= -0.45; c.vx *= 0.6 }
      }
    }
    if (c && c.y > 1400) c.rest = true
  }

  // ---- what he does ----
  *attack() {
    if (this.small) return yield* this.duel()
    const n = this.phase
    let picks = ['arsenal', 'arsenal', 'pillars', 'slap', 'clap', 'poke']
    if (n >= 2) picks.push('copies', 'pillars')
    if (n === 3) picks = ['bigLeap', 'sweep', 'meteors', 'bigLeap', 'sweep', 'meteors', 'arsenal', 'slap', 'copies']
    if (Game.world.enemies.length > 3) picks = picks.filter(p => p !== 'copies')
    const next = pick(picks.filter(p => p !== this._last))
    this._last = next
    yield* this[next]()
    this.hands()
    yield* this.bask()
  }

  /** He sinks down to admire himself: the time to punch him. */
  *bask() {
    const t = this.targetPos(), x = clamp(t.x + (this.x > t.x ? 1 : -1) * rnd(170, 330), 420, 1500)
    this.look()
    yield* this.move(x, 850, 0.6)
    this.look()
    const pose = pick(['chin', 'hips', 'mirror', 'hips'])
    if (pose === 'chin') this.hands(26, -190, -60, -120)
    else if (pose === 'hips') this.hands(40, -105, -45, -105)
    else this.hands(75, -215, -50, -130)
    if (Math.random() < 0.45) this.say(pick(['SO SHINY.', 'WORSHIP LATER.', 'I DREW THAT ARM.', 'ADMIRE ME.', 'IS MY HALO STRAIGHT?', 'YOU ARE A DOODLE.']))
    yield [1.7, 1.45, 1.2][this.phase - 1]
    this.hands()
  }

  /** Weapons circle him; one after another glows, shows its line and fires. */
  *arsenal() {
    this.look()
    yield* this.move(this.x < 960 ? rnd(380, 650) : rnd(1270, 1540), 700, 0.45)
    this.look()
    const ids = GUNS.map(id => ({ id, r: Math.random() })).sort((a, b) => a.r - b.r).map(o => o.id).slice(0, 2 + Math.min(this.phase, 2))
    this.orbit = ids.map(([id]) => ({ id, hot: 0 }))
    this.hands(95, -225, -95, -225)
    Sfx.play('pickup', 1, 0.6)
    yield 0.45
    for (let i = 0; i < ids.length; i++) {
      const [id, shots] = ids[i], o = this.orbit[i], t = this.targetPos(), from = this.orbitAt(i)
      o.aim = norm(t.x - from.x, t.y - from.y)
      o.hot = 1
      this.face = t.x < this.x ? -1 : 1
      this.hands(125, -190 + o.aim.y * 60, -70, -140)
      Fx.warnLine(from.x, from.y, from.x + o.aim.x * 1500, from.y + o.aim.y * 1500, id === 'shotgun' ? 130 : id === 'rocket' || id === 'grenade' ? 60 : 24, 0.6)
      Sfx.play('charge', 0.6, 1.4)
      yield 0.6
      for (let n = 0; n < shots; n++) {
        const p = this.orbitAt(i)
        Weapons.use(id, p.x, p.y, o.aim, 'enemy', null, soft(id))
        yield Math.max(0.08, Weapons.DATA[id].rate * 0.8)
      }
      o.hot = -1
      yield 0.2
    }
    this.orbit = []
  }
  orbitAt(i) {
    const n = this.orbit.length, a = this.age * 0.5 + i * TAU / n
    return P(this.x + Math.cos(a) * 190, clamp(this.cy - 150 + Math.sin(a) * 125, 120, 800))
  }

  /** Pillars of lightning where the players are. */
  *pillars() {
    this.look()
    this.hands(40, -310, -40, -310)
    this.say('SMITE!', 0.9)
    for (let n = 0; n < 1 + Math.min(this.phase, 2); n++) {
      const xs = Game.world.players().map(f => clamp(f.x + f.vx * 0.3, 150, 1770))
      const t = this.targetPos().x
      for (const d of [rnd(230, 460), -rnd(230, 460)]) xs.push(clamp(t + d, 150, 1770))
      for (const x of xs) Fx.warnLine(x, -150, x, 1000, 90, 0.85, '#8ad0ff')
      Sfx.play('laser_charge', 0.7)
      yield 0.85
      for (const x of xs) bolt(x)
      yield 0.4
    }
  }

  /** A giant hand of light sweeps the floor: jump it. */
  *slap() {
    const dir = this.targetPos().x < 960 ? -1 : 1, x0 = dir > 0 ? 60 : 1860, y = FLOOR - 52
    this.face = dir
    const h = this.hand = { x: x0, y, angle: dir > 0 ? 0 : Math.PI, a: 0, s: 1 }
    this.hands(-120, -250)
    Fx.warnLine(x0, y, 1920 - x0, y, 104, 1)
    Sfx.play('warn')
    yield* this.over(1, t => { h.a = t; h.x = x0 - dir * 60 * t })
    this.hands(150, -150)
    Sfx.play('whoosh', 1, 0.5)
    const speed = 1250 + this.phase * 100
    while (dir > 0 ? h.x < 1900 : h.x > 20) {
      h.x += dir * speed * Game.dt
      Combat.hitLine(h.x - dir * 30, y, h.x + dir * 75, y, 92, 20, 900, 'enemy', P(h.x - dir * 150, y))
      if (Math.random() < 0.3) Fx.smoke(h.x, FLOOR, '#fff0c0', 1, 26, 80)
      yield 0
    }
    yield* this.over(0.25, t => { h.a = 1 - t })
    this.hand = null
  }

  /** The finger of god pokes down. Twice, or three times. */
  *poke() {
    this.look()
    this.hands(130, -250)
    const h = this.hand = { x: this.targetPos().x, y: 160, angle: Math.PI / 2, a: 0, s: 1.1, point: true }
    for (let n = 0; n < this.phase + 1; n++) {
      const x = clamp(this.targetPos().x, 160, 1760), y = Game.world.groundY(x, 200) ?? FLOOR
      Fx.warnCircle(x, y - 20, 95, 0.75)
      Sfx.play('charge', 0.7, 0.8)
      const a = h.x, b = h.y
      yield* this.over(0.6, t => { h.x = lerp(a, x, t); h.y = lerp(b, y - 420, t); h.a = Math.max(h.a, t) }, ease.io)
      yield 0.15
      yield* this.move(x, y - 90, 0.09, ease.in, h)
      Combat.hitCircle(x, y - 30, 100, 24, 900, 'enemy')
      bang(x, y, 14)
      yield 0.3
    }
    yield* this.over(0.2, t => { h.a = 1 - t })
    this.hand = null
  }

  /** One great clap: waves run along the floor. */
  *clap() {
    yield* this.move(clamp(this.x, 500, 1420), 848, 0.5)
    this.look()
    for (let n = 0; n < (this.phase >= 2 ? 3 : 2); n++) {
      this.hands(150, -185, -150, -185)
      Fx.warnCircle(this.x, FLOOR - 40, 180, 0.65)
      Sfx.play('charge', 0.8, 0.6)
      yield 0.65
      this.hands(8, -165, -8, -165)
      yield 0.09
      Sfx.play('thunder')
      Fx.shake(16)
      Fx.ring(this.x, this.cy - 165, 330, '#fff6d0', 0.4)
      this.say('CLAP.', 0.6)
      Combat.hitCircle(this.x, FLOOR - 90, 185, 18, 1000, 'enemy')
      this.waves(this.x)
      yield 0.35
    }
  }
  waves(x) {
    for (const d of [-1, 1]) Shot.spawn(x + d * 90, FLOOR - 26, d * (560 + this.phase * 60), 0, {
      dmg: 14, knock: 650, r: 24, life: 2.4, walls: false, turn: false, reflect: false, art: drawWave,
    })
  }

  /** Little gods. Bad copies, and they know it. */
  *copies() {
    this.look()
    this.hands(130, -130, -130, -130)
    this.say('MORE ME!')
    const left = 3 - Game.world.enemies.filter(e => e instanceof Copy).length
    for (let i = 0; i < Math.min(left, 2); i++) {
      const x = [520, 1400, 960][(i + Math.floor(rnd(3))) % 3]
      Fx.warnCircle(x, FLOOR - 70, 75, 0.6, GOLD)
      Sfx.play('charge', 0.6, 1.7)
      yield 0.6
      new Copy(x, FLOOR - 40).add()
      Fx.flash(x, FLOOR - 70, 100, GOLD, 0.2)
      Sfx.play('teleport')
    }
    yield 0.5
  }

  /** Copied from Big Stick: up and down with a bang and waves. */
  *bigLeap() {
    this.band = true
    this.say('I DO BIG STICK!')
    this.hands(60, -90, -60, -90)
    for (let i = 0; i < 2; i++) {
      const x = clamp(this.targetPos().x, 300, 1620)
      yield* this.move((this.x + x) / 2, 470, 0.45, ease.out)
      Fx.warnCircle(x, FLOOR - 30, 180, 0.75)
      Sfx.play('warn')
      yield* this.move(x, 450, 0.55)
      yield 0.2
      yield* this.move(x, FLOOR, 0.16, ease.in)
      Combat.hitCircle(x, FLOOR - 40, 185, 30, 1100, 'enemy')
      bang(x, FLOOR, 26)
      this.waves(x)
      yield 0.55
    }
    this.band = false
  }

  /** Copied from the gunship and the eye: a beam at floor height, then at ledge height. */
  *sweep() {
    const dir = this.targetPos().x < 960 ? -1 : 1, x0 = dir > 0 ? 170 : 1750
    this.say('PEW. BUT HOLY.')
    yield* this.move(x0, 800, 0.6)
    this.face = dir
    for (const y of pick([[FLOOR - 40, 640], [640, FLOOR - 40]])) {
      yield* this.move(x0, y + 213, 0.3)
      const b = this.beam = { x: x0, y, x2: x0 + dir * 1900, on: false }
      this.hands(70, -235, -40, -150)
      Fx.warnLine(b.x + dir * 40, y, b.x2, y, 44, 0.85)
      Sfx.play('laser_charge')
      yield 0.85
      b.on = true
      Sfx.play('laser_beam')
      Fx.shake(10)
      for (let t = 0; t < 0.55; t += Game.dt) {
        Combat.hitLine(x0 + dir * 40, y, b.x2, y, 40, 22, 700, 'enemy', P(x0, y))
        yield 0
      }
      this.beam = null
      yield 0.2
    }
  }

  /** Copied from the yeti and the golem: things fall from the sky. */
  *meteors() {
    this.say('RAIN! NOW!')
    yield* this.move(960, 560, 0.5)
    this.hands(110, -300, -110, -300)
    for (let i = 0; i < 9; i++) {
      const x = i % 3 === 0 ? clamp(this.targetPos().x, 160, 1760) : rnd(220, 1700)
      const y = Game.world.groundY(x, 100) ?? FLOOR
      Fx.warnCircle(x, y - 10, 80, 0.95)
      const from = x + rnd(-180, 180)
      Shot.spawn(from, -130, (x - from) / 0.95, (y + 130) / 0.95, {
        dmg: 0, r: 24, color: '#ff9a3a', turn: false, reflect: false, art: drawMeteor,
        onEnd: s => { Combat.explode(s.x, s.y, 85, 20, 'enemy'); Fx.chunks(s.x, s.y, '#6b4a5a', 6) },
      })
      Sfx.play('missile', 0.4, 0.7)
      yield 0.24
    }
    yield 0.8
  }

  // ---- phase 4: small, fast, very upset ----
  *duel() {
    this.look()
    const t = this.targetPos(true), gap = Math.abs(t.x - this.x)
    yield* this[gap > 420 ? pick(['dash', 'dive', 'chase']) : pick(['slashes', 'slashes', 'punches', 'dive', 'dash'])]()
    this.walk = 0
    this.hands()
    if (Math.random() < 0.3) {
      this.say(pick(['STOP IT!', 'I AM STILL GOD!', 'RUDE!!', 'MY BEST CROWN!', 'HOLD STILL!', 'NO FAIR!']), 1)
      this.lean = 1
      Sfx.play('boss_hurt', 1, 1.8)
      yield 0.8
      this.lean = 0
    } else yield 0.45
  }
  *chase() {
    for (let i = 0; i < 30; i++) {
      this.look()
      const t = this.targetPos(true)
      if (Math.abs(t.x - this.x) < 110) break
      this.walk = this.face * 470
      if (this.floor && (t.y < this.cy - 160 || Game.world.groundY(this.x + this.face * 80, this.y - 30, 400) === null)) this.vy = -900
      yield 0.05
    }
    this.walk = 0
  }
  *slashes() {
    yield* this.chase()
    this.rig.weapon = 'lightsaber'
    for (let i = 0; i < 3; i++) {
      this.look()
      const f = this.face
      Fx.warnCircle(this.x + f * 85, this.y - 70, 80, 0.38)
      Sfx.play('charge', 0.4, 2)
      yield 0.38
      this.rig.swing(0.2)
      this.vx = f * 420
      Sfx.play('zap', 0.6, 0.55)
      yield 0.08
      if (Combat.hitCircle(this.x + f * 70, this.y - 70, 82, 16, 650, 'enemy', P(this.x, this.y - 70))) Fx.hitstop(0.05)
      yield 0.2
    }
  }
  *punches() {
    yield* this.chase()
    this.rig.weapon = ''
    for (let i = 0; i < 5; i++) {
      this.look()
      const f = this.face
      if (i === 0 || i === 4) { Fx.warnCircle(this.x + f * 70, this.y - 80, 70, 0.4); Sfx.play('charge', 0.4, 2); yield 0.4 }
      this.rig.punch(P(f, 0))
      this.vx = f * 300
      Sfx.play('punch', 1, 1.3)
      yield 0.06
      if (Combat.hitCircle(this.x + f * 65, this.y - 85, 56, i === 4 ? 18 : 7, i === 4 ? 1100 : 200, 'enemy', P(this.x, this.y - 85)) && i === 4) Fx.text(this.x + f * 90, this.y - 130, 'DIVINE!', GOLD, 40)
      yield 0.1
    }
  }
  *dash() {
    this.look()
    const f = this.face
    this.rig.weapon = 'lightsaber'
    Fx.warnLine(this.x, this.y - 65, clamp(this.x + f * 700, 120, 1800), this.y - 65, 90, 0.55)
    Sfx.play('warn')
    this.rig.crouch = 1
    yield 0.55
    this.rig.crouch = 0
    Sfx.play('whoosh')
    for (let i = 0; i < 14; i++) {
      this.walk = this.vx = f * 1150
      this.rig.swing(0.2)
      Combat.hitCircle(this.x + f * 50, this.y - 65, 65, 18, 800, 'enemy', P(this.x, this.y - 65))
      if (i % 2 === 0) Fx.smoke(this.x, this.y - 60, GOLD, 1, 30, 40)
      yield 0.04
      if (this.floor && Game.world.groundY(this.x + f * 110, this.y - 30, 400) === null) break
    }
    this.walk = this.vx = 0
    yield 0.5
  }
  *dive() {
    this.look()
    const x = clamp(this.targetPos().x, 260, 1660), y = Game.world.groundY(x, 300) ?? FLOOR, air = 0.8
    Fx.warnCircle(x, y - 20, 110, air)
    Sfx.play('jump', 1, 1.5)
    this.rig.crouch = 1
    yield 0.12
    this.rig.crouch = 0
    this.vy = (y - this.y - G * air * air / 2) / air
    this.walk = this.vx = (x - this.x) / air
    yield 0.2
    for (let t = 0; t < 1.5 && !this.floor; t += 0.03) yield 0.03
    this.walk = this.vx = 0
    Combat.hitCircle(this.x, this.y - 30, 115, 20, 900, 'enemy')
    bang(this.x, this.y, 16)
    yield 0.6
  }

  // ---- shows ----
  interrupt() {
    this.orbit = []
    this.hand = this.beam = null
    this.band = false
    this.walk = this.lean = 0
    this.rig.crouch = 0
    this.rig.handGoal = [null, null]
  }
  *phaseIn(phase) {
    const level = Game.world.level
    level.mood = phase - 1
    if (phase < 4) {
      yield* this.move(960, 640, 0.5)
      this.say(phase === 2 ? 'ENOUGH! MY HOUSE, MY RULES!' : 'I MADE THEM ALL, YOU KNOW.', 1.8)
      this.hands(160, -250, -160, -250)
      Sfx.play('boss_roar', 1, phase === 2 ? 1.2 : 0.9)
      for (let i = 0; i < 6; i++) {
        bolt(phase === 2 ? [480, 1440, 700, 1220, 300, 1620][i] : rnd(150, 1770), 0)
        Fx.shake(14)
        yield 0.18
      }
      if (phase === 2) Sfx.play('crumble', 1, 0.6)
      Fx.ring(this.x, this.cy - 130, 600, GOLD, 0.7)
      yield 0.4
      this.hands()
      return
    }
    for (const e of Game.world.enemies) if (e !== this) e.kill()
    this.say('WAIT. WHAT IS THIS?', 1.1)
    yield* this.move(960, 420, 0.5)
    this.hands(60, -300, -60, -300)
    for (let i = 0; i < 4; i++) {
      Combat.explode(this.x + rnd(-80, 80), this.cy - rnd(60, 220), 80, 0, 'player', GOLD)
      this.rig.push(rnd(-700, 700), -200)
      yield 0.18
    }
    this.crownOn = false
    this.crown = { x: this.x, y: this.cy - 270, vx: -240, vy: -700, rot: 0, rest: false }
    Sfx.play('tink', 1, 0.5)
    Fx.flash(this.x, this.cy - 130, 300, '#ffffff', 0.3)
    this.small = true
    const mid = this.cy - 130
    this.rig = Object.assign(new Rig(), { k: SMALL, width: 8, stiffness: 600, damping: 24, extra: this.rig.extra })
    this.y = mid + 70
    this.bob = 0
    this.vx = this.vy = 0
    this.w = 36
    this.h = 130
    for (let t = 0; t < 2 && !this.floor; t += 0.03) yield 0.03
    bang(this.x, this.y, 14)
    this.look()
    this.say('MY... MY CROWN!!', 1.3)
    this.lean = 1
    yield 1.1
    this.lean = 0
    this.rig.weapon = 'lightsaber'
    Sfx.play('boss_roar', 1, 2)
    yield 0.3
  }

  *death() {
    const level = Game.world.level
    level.mood = 0
    this.rig.weapon = ''
    this.walk = this.vx = this.vy = 0
    this.small = false // no more falling
    this.say('NO NO NO. NOT LIKE THIS.', 1.6)
    yield* this.move(clamp(this.x, 500, 1420), 620, 1)
    this.rig.handGoal = [P(-90, -110), P(90, -110)]
    this.say('I DREW YOU!', 1.1)
    for (let i = 0; i < 6; i++) {
      this.rig.push(rnd(-900, 900), rnd(-500, 100))
      Combat.explode(this.x + rnd(-110, 110), this.y - rnd(10, 160), 60, 0, 'player', GOLD)
      yield 0.17
    }
    const p = this.pencil = { x: this.x + 900, y: -200 }
    Sfx.play('whoosh', 1, 0.4)
    yield* this.move(this.x, this.y - 90, 0.55, ease.out, p)
    this.say('...IS THAT A PENCIL?', 1)
    yield 0.8
    for (let i = 0; i < 8; i++) { // rubbed out
      yield* this.move(this.x + (i % 2 ? 75 : -75), this.y - 180 + i * 24, 0.13, ease.io, p)
      this.rig.alpha = 1 - (i + 1) / 9
      Fx.chunks(p.x, p.y, '#ff9ab0', 8, 350, 10)
      Fx.smoke(p.x, p.y, '#ffffff', 3, 24, 150)
      Sfx.play('swing', 1, 1.6)
    }
    this.hidden = true
    Combat.explode(this.x, this.y - 100, 260, 0, 'player', GOLD)
    Fx.flash(this.x, this.y - 100, 700, '#ffffff', 0.5)
    Fx.text(this.x, this.y - 200, 'ERASED', '#ff9ab0', 110)
    Sfx.play('thunder')
    yield 1
  }

  // ---- looks ----
  drawBack(ctx) {
    const k = this.rig.k
    if (!this.rig.pos.length || this.small || this.dead) return
    const h = this.rig.pos[HEAD], a = this.age * 0.25
    glow(ctx, this.x, this.cy - 40 * k, 130 * k, '#ffd870', 0.4)
    ctx.fillStyle = alpha('#fff2b0', 0.13)
    ctx.beginPath()
    for (let i = 0; i < 14; i++) {
      const b = a + i * TAU / 14, r = i % 2 ? 150 : 215
      ctx.moveTo(h.x, h.y)
      ctx.arc(h.x, h.y, r, b - 0.07, b + 0.07)
    }
    ctx.fill()
    for (const [r, w, c] of [[66, 11, EDGE], [66, 6, '#fff0a8'], [80, 2.5, '#ffd35a']]) {
      ctx.strokeStyle = c
      ctx.lineWidth = w
      ctx.beginPath(); ctx.arc(h.x - this.face * 6, h.y - 8, r, 0, TAU); ctx.stroke()
    }
  }

  draw(ctx) {
    const r = this.rig, k = r.k, f = this.face
    if (!r.pos.length) return
    const n = r.pos[NECK], hip = r.pos[HIP], t = this.age * (this.small ? 9 : 2.4)
    ctx.save()
    if (this.lean) { // stamping mad
      ctx.translate(this.x + Math.sin(this.age * 45) * 4, this.y)
      ctx.rotate(Math.sin(this.age * 30) * 0.07)
      ctx.translate(-this.x, -this.y)
    }
    ctx.globalAlpha = r.alpha
    // cape, waving behind
    const wave = i => Math.sin(t - i) * 7 * k, len = this.small ? 0.62 : 1
    const cape = [n.x + 8 * k * f, n.y + 2 * k, n.x - 8 * k * f, n.y + 2 * k,
      n.x - f * (28 * k + wave(1)), n.y + 32 * k * len, n.x - f * (48 * k + wave(2)), n.y + 66 * k * len + wave(3),
      hip.x - f * (26 * k + wave(3)), n.y + 58 * k * len, hip.x - f * (12 * k - wave(4)), n.y + 72 * k * len, hip.x + f * 6 * k, hip.y]
    poly(ctx, cape, this.small ? '#7a2a5c' : '#8d2f8f', EDGE, 4)
    line(ctx, cape.slice(4, 12), '#ffd35a', 1.6 * k)
    r.draw(ctx)
    ctx.globalAlpha = r.alpha
    // sash and collar over the body
    line(ctx, [n.x - 9 * k, n.y + 2 * k, hip.x + 4 * k * f, hip.y - 4 * k], EDGE, 6.5 * k)
    line(ctx, [n.x - 9 * k, n.y + 2 * k, hip.x + 4 * k * f, hip.y - 4 * k], '#f6f2ff', 4.5 * k)
    line(ctx, [hip.x - 6 * k, hip.y - 3 * k, hip.x + 6 * k, hip.y - 3 * k], '#ffd35a', 4 * k)
    circle(ctx, hip.x + f * k, hip.y - 3 * k, 2.5 * k, '#ff4a70')
    ctx.restore()
    ctx.globalAlpha = 1
    if (this.crown) drawCrown(ctx, this.crown.x, this.crown.y, this.crown.rot, 1.2)
    this.orbit.forEach((o, i) => {
      if (o.hot < 0) return
      const p = this.orbitAt(i), a = o.aim ? Math.atan2(o.aim.y, o.aim.x) : Math.atan2(p.y - this.cy + 150, p.x - this.x)
      glow(ctx, p.x, p.y, o.hot ? 110 : 60, o.hot ? '#ff4030' : '#ffd870', o.hot ? 0.9 + 0.1 * Math.sin(this.age * 30) : 0.7)
      Weapons.draw(ctx, o.id, p.x, p.y, a, o.hot ? 1.9 : 1.5)
    })
    if (this.beam?.on) {
      const b = this.beam, h = r.pos[HEAD], j = rnd(0.85, 1.15)
      line(ctx, [h.x, h.y, b.x + f * 40, b.y], '#fff6d0', 8)
      line(ctx, [b.x + f * 40, b.y, b.x2, b.y], alpha('#ff5a3a', 0.5), 52 * j)
      line(ctx, [b.x + f * 40, b.y, b.x2, b.y], '#ffd35a', 28 * j)
      line(ctx, [b.x + f * 40, b.y, b.x2, b.y], '#ffffff', 12)
      for (let i = 0; i < 8; i++) glow(ctx, b.x + f * (40 + i * 240), b.y, 100 * j, '#ff9a40', 0.6)
    }
    if (this.hand) drawHand(ctx, this.hand, this.age)
    if (this.pencil) drawPencil(ctx, this.pencil.x, this.pencil.y)
    if (this.wordsT > 0) this.drawWords(ctx)
  }

  drawWords(ctx) {
    ctx.font = `900 30px ${FONT}`
    ctx.textAlign = 'center'
    const w = ctx.measureText(this.words).width + 40, h = this.rig.pos[HEAD]
    const x = clamp(h.x, w / 2 + 20, 1900 - w / 2), y = Math.max(40, h.y - this.rig.k * 24 - 62)
    poly(ctx, [x - 14, y + 22, x + 14, y + 22, clamp(h.x, x - 40, x + 40), y + 46], '#ffffff', EDGE, 4)
    box(ctx, x - w / 2, y - 27, w, 52, 18, '#ffffff', EDGE, 4)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x - 12, y + 19, 24, 5)
    ctx.fillStyle = '#2a1440'
    ctx.fillText(this.words, x, y + 10)
  }

  drawFace(ctx) {
    const h = this.rig.pos[HEAD], f = this.face, s = this.rig.k / BIG, mad = this.small
    ctx.save()
    ctx.translate(h.x, h.y)
    ctx.scale(s, s)
    const t = this.targetPos(true), look = norm(t.x - h.x, t.y - h.y), blink = this._blink < 0
    for (const e of [-1, 1]) {
      const x = f * 9 + e * 12, y = -3
      if (blink) line(ctx, [x - 8, y, x + 8, y], EDGE, 4)
      else {
        circle(ctx, x, y, 8.5, EDGE)
        circle(ctx, x, y, 7, '#ffffff')
        circle(ctx, x + look.x * 3.5, y + look.y * 3.5, mad ? 2.4 : 3.6, '#2a1440')
        if (!mad) poly(ctx, [x - 9, y - 9, x + 9, y - 9, x + 9, y - 2, x - 9, y - 2], '#e8c675') // bored lids
      }
      // one brow up: he is better than you; both down: he is furious
      if (mad) line(ctx, [x - 9 * e, y - 6, x + 9 * e, y - 16], EDGE, 6)
      else line(ctx, [x - 9, y - (e === f ? 17 : 11), x + 9, y - (e === f ? 15 : 11)], EDGE, 5)
    }
    if (this.wordsT > 0 || mad) { // shouting
      ctx.fillStyle = EDGE
      ctx.beginPath(); ctx.ellipse(f * 10, 17, 9, 4 + 4 * Math.abs(Math.sin(this.age * 14)), 0, 0, TAU); ctx.fill()
    } else line(ctx, [f * 1, 17, f * 11, 18, f * 22, 11], EDGE, 4) // smirk
    if (this.band) {
      line(ctx, [-35, -21, 35, -21], '#f4efe6', 11)
      line(ctx, [-f * 35, -20, -f * 66, -8 + Math.sin(this.age * 7) * 7, -f * 92, -2], '#f4efe6', 8)
    }
    ctx.restore()
    if (this.crownOn) drawCrown(ctx, h.x, h.y - 15 * this.rig.k + Math.sin(this.age * 3) * 3, f * 0.12, 1.25)
  }
}

/** A weak little copy. */
class Copy extends Minion {
  constructor(x, y) {
    super(x, y, { hp: 30, w: 34, h: 100, contact: 8, color: GOLD, life: 16 })
    this.rig = Object.assign(new Rig(), { k: 1.05, width: 8, color: '#fff0b8' })
  }
  shapes() { return [{ x: this.x, y: this.y - 24, x2: this.x, y2: this.y - 62, r: 20 }, { x: this.x, y: this.y - 82, r: 18, mult: 1.6, part: 'head' }] }
  update(dt) {
    const p = Game.world.players().sort((a, b) => dist(a, this) - dist(b, this))[0]
    const dir = p ? Math.sign(p.x - this.x) || 1 : 1
    const edge = this.floor && Game.world.groundY(this.x + dir * 50, this.y - 20, 400) === null
    this.vx = toward(this.vx, edge || this.age < 0.7 ? 0 : dir * 170, 900 * dt)
    if (this.floor && p && p.y < this.y - 90 && Math.random() < dt) this.vy = -850
    Object.assign(this.rig, { vx: this.vx, vy: this.vy, grounded: !!this.floor, aim: P(dir, 0), flash: this.flash })
    this.rig.step(dt, this.x, this.y)
  }
  draw(ctx) {
    this.rig.draw(ctx)
    const h = this.rig.pos[HEAD]
    if (!h) return
    for (const e of [-6, 8]) circle(ctx, h.x + e, h.y - 1, 2.6, EDGE)
    line(ctx, [h.x - 5, h.y + 9, h.x + 1, h.y + 6, h.x + 7, h.y + 9], EDGE, 2.5) // sad mouth
    drawCrown(ctx, h.x + 5, h.y - 16, 0.3, 0.5, '#d8d0c0') // a paper crown
  }
}

function bang(x, y, power) {
  Sfx.play('slam')
  Fx.shake(power)
  Fx.ring(x, y, power * 9, '#fff0b0', 0.4)
  Fx.chunks(x, y - 8, '#e6def2', 9, 600)
  Fx.smoke(x, y, '#ffffff', 7, 36, 340)
}
function bolt(x, dmg = 22) {
  const end = Game.world.groundY(x, -150, 1500) ?? 1150
  let px = x, py = -200
  while (py < end) {
    const ny = Math.min(end, py + rnd(70, 140)), nx = ny === end ? x : x + rnd(-34, 34)
    Fx.line(px, py, nx, ny, '#bfe6ff', 13, 0.28)
    Fx.line(px, py, nx, ny, '#ffffff', 5, 0.2)
    px = nx
    py = ny
  }
  Fx.flash(x, end, 90, '#bfe6ff', 0.2)
  Fx.burst(x, end, '#8ad0ff', 10, { speed: 600, spread: 1.4 })
  Fx.shake(9)
  Sfx.play('thunder', 0.7, rnd(0.9, 1.3))
  if (dmg) Combat.hitLine(x, -200, x, end - 10, 80, dmg, 700, 'enemy', P(x, end + 40))
}

function drawCrown(ctx, x, y, rot, s, color = GOLD) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.scale(s, s)
  if (color === GOLD) glow(ctx, 0, -12, 56, '#ffe070', 0.8)
  poly(ctx, [-26, 6, -30, -24, -14, -10, 0, -34, 14, -10, 30, -24, 26, 6], color, EDGE, 4)
  for (const [px, py] of [[-30, -24], [0, -34], [30, -24]]) { circle(ctx, px, py, 5.5, EDGE); circle(ctx, px, py, 3.5, '#fff6d0') }
  circle(ctx, 0, -4, 5, color === GOLD ? '#ff3f70' : '#9a9080')
  ctx.restore()
}
function drawHand(ctx, h, age) {
  ctx.save()
  ctx.translate(h.x, h.y)
  ctx.rotate(h.angle)
  ctx.scale(h.s, Math.cos(h.angle) < -0.5 ? -h.s : h.s)
  ctx.globalAlpha = h.a
  glow(ctx, 0, 0, 190, '#ffd870', 0.8)
  glow(ctx, -140, 0, 110, '#ffd870', 0.6)
  const fingers = h.point
    ? [[-10, -12, 108, -8, 38], [-18, 14, 34, 18, 30], [-26, 34, 20, 38, 28], [-40, -30, 6, -44, 26]]
    : [[10, -30, 92, -42, 26], [16, -8, 108, -10, 27], [14, 16, 100, 20, 26], [6, 36, 78, 46, 23], [-30, -34, 24, -72, 26]]
  const wob = Math.sin(age * 8) * 3
  for (const [w, c] of [[9, EDGE], [0, '#fff2bc']]) {
    line(ctx, [-150, 0, -40, 0], c, 46 + w)
    for (const [ax, ay, bx, by, t] of fingers) line(ctx, [ax, ay, bx, by + wob], c, t + w)
    circle(ctx, -16, 2, 46 + w / 2, c)
  }
  line(ctx, [-104, -22, -100, 22], '#ffb830', 13)
  circle(ctx, -18, 4, 22, '#ffffff')
  ctx.restore()
  ctx.globalAlpha = 1
}
function drawPencil(ctx, x, y) { // eraser end at x, y
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.75)
  poly(ctx, [0, -52, 70, -52, 70, 52, 0, 52, -18, 30, -18, -30], '#ff8aa8', EDGE, 6)
  poly(ctx, [70, -56, 130, -56, 130, 56, 70, 56], '#c9d2e0', EDGE, 6)
  for (const i of [86, 104]) line(ctx, [i, -54, i, 54], '#8d96aa', 7)
  poly(ctx, [130, -52, 620, -52, 620, 52, 130, 52], '#ffc83a', EDGE, 6)
  poly(ctx, [130, -18, 620, -18, 620, 18, 130, 18], '#ffdf7a')
  poly(ctx, [620, -52, 740, 0, 620, 52], '#f0c89a', EDGE, 6)
  poly(ctx, [706, -14, 740, 0, 706, 14], '#2a2a34')
  ctx.restore()
}
function drawWave(ctx, s) {
  const d = Math.sign(s.vx), h = 48 + 10 * Math.sin(s.age * 40)
  glow(ctx, 0, 0, 95, '#ffd870', 0.9)
  poly(ctx, [-64 * d, 26, -10 * d, 26 - h * 0.6, 22 * d, 26 - h, 30 * d, 26], '#ffd35a', EDGE, 3)
  poly(ctx, [-30 * d, 26, 2 * d, 26 - h * 0.35, 20 * d, 26 - h * 0.6, 22 * d, 26], '#ffffff')
}
function drawMeteor(ctx, s) {
  const d = norm(s.vx, s.vy)
  for (let i = 3; i > 0; i--) glow(ctx, -d.x * i * 34, -d.y * i * 34, 56 - i * 9, '#ff7a30', 0.8)
  const pts = []
  for (let i = 0; i < 8; i++) { const p = polar(s.age * 6 + i * TAU / 8, 22 + i * 7 % 9); pts.push(p.x, p.y) }
  poly(ctx, pts, '#6b4a5a', EDGE, 4)
  circle(ctx, d.x * 8, d.y * 8, 9, '#ffb050')
}

// ---- the temple ----
function puff(ctx, x, y, s, color) { // one soft cloud, flat bottom
  ctx.fillStyle = color
  ctx.beginPath()
  for (const [dx, dy, r] of [[0, 0, 70], [-85, 24, 48], [80, 22, 54], [-40, -16, 50], [42, -24, 46], [150, 40, 32], [-145, 42, 30]]) {
    ctx.moveTo(x + (dx + r) * s, y + dy * s)
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, TAU)
  }
  ctx.fill()
}
function marble(ctx, s) {
  const L = Game.world.level, warn = s === L.sinking && L.sinkT < 1.4
  const x = s.x + (warn ? rnd(-3, 3) : 0), { y, w, h } = s, mid = x + w / 2
  if (s.oneway) {
    box(ctx, x, y, w, h + 6, 6, '#c4bbdb', EDGE, 4)
    box(ctx, x, y, w, 7, 3, '#ffd35a')
    for (let i = x + 26; i < x + w - 20; i += 44) line(ctx, [i, y + 12, i, y + h + 2], '#b9aed0', 5)
    glow(ctx, mid, y + h + 14, 60, '#9ad8ff', 0.6)
    return
  }
  // hanging rock under the slab
  poly(ctx, [x + 14, y + h - 4, x + w - 14, y + h - 4, x + w * 0.74, y + h + 50, x + w * 0.6, y + h + 34, mid - 10, y + h + 92, x + w * 0.34, y + h + 40, x + w * 0.2, y + h + 56], '#6b5a8c', EDGE, 4)
  glow(ctx, mid - 10, y + h + 92, 46, '#9ad8ff', 0.8)
  box(ctx, x, y, w, h, 8, '#b5abce', EDGE, 4)
  ctx.fillStyle = '#8d82ad'
  ctx.fillRect(x + 3, y + 36, w - 6, h - 39)
  for (let i = x + 36; i < x + w - 30; i += 62) { // fluted columns
    ctx.fillStyle = '#5f5484'
    ctx.fillRect(i, y + 34, 16, h - 44)
    ctx.fillStyle = '#c4bbdb'
    ctx.fillRect(i + 16, y + 34, 6, h - 44)
  }
  box(ctx, x, y, w, 12, 5, '#ffd35a')
  box(ctx, x + 4, y + 22, w - 8, 8, 2, '#d8d2ea')
  line(ctx, [x + w * 0.2, y + 14, x + w * 0.26, y + 22, x + w * 0.22, y + 31], '#a498c0', 3)
  if (warn) {
    ctx.fillStyle = alpha('#ff3030', 0.25 + 0.2 * Math.sin(L.time * 22))
    ctx.fillRect(x, y, w, h)
  }
}

/** Floating marble temple above the clouds. Phase 2 and 3: the slabs drift apart and one sinks now and then. */
export class Level extends BaseLevel {
  skyTop = '#0f0c33'
  skyBottom = '#8a4a7e'
  accent = '#ffd35a'
  ambient = 'dust'
  spawns = [P(330, FLOOR), P(440, FLOOR), P(550, FLOOR), P(1560, FLOOR)]
  dropX = [330, 1590]
  zoomMax = 1.3
  mood = 0       // phase - 1, set by the boss
  spread = 0     // 0..1, how far the temple is apart
  sinking = null
  sinkT = 0
  _wait = 3; _dark = 0; _spreadT = 0

  build() {
    this.slabs = [200, 710, 1220].map(x => this.addSolid(x, FLOOR, x === 710 ? 510 : 500, 100, { art: marble, home: x, drop: 0 }))
    this.ledges = [[340, 680], [1300, 680], [820, 510]].map(([x, y]) => this.addLedge(x, y, 280, 22, { art: marble, home: x, homeY: y }))
  }
  update(dt) {
    for (const f of this.world.fighters) if (!f.dead && f.y > 1080 && f.vy > 0) { // the clouds bounce you back: it costs health, not a life
      f.takeHit(9, 0, 0, f.x, f.y + 40)
      if (f.dead) continue
      Fx.smoke(f.x, 1080, '#ffffff', 10, 40, 260, 0.6)
      f.x = clamp(f.x, 340, 1580) // thrown up, not bounced: nobody gets stuck under a slab
      f.y = 400
      f.vx = 0
      f.vy = -500
      f.safe(1)
      Fx.ring(f.x, f.y - 46, 90, '#ffffff', 0.4)
      Sfx.play('boing', 0.8)
    }
    const wild = this.mood === 1 || this.mood === 2
    this.spread = toward(this.spread, wild ? 1 : 0, dt * 0.6)
    this._dark = toward(this._dark, this.mood * 0.11, dt * 0.2)
    this._spreadT = wild ? this._spreadT + dt : this._spreadT
    const gap = this.spread * (75 + 45 * Math.sin(this._spreadT * 0.55))
    this.slabs.forEach((s, i) => {
      s.x = s.home + (i - 1) * gap
      const t = this.sinkT
      s.drop = s === this.sinking ? clamp(Math.min((t - 1.4) / 0.8, (5.2 - t) / 0.8), 0, 1) : 0
      s.y = FLOOR + s.drop * 160 + Math.sin(this.time * 1.4 + i * 2.1) * 12 * this.spread
    })
    this.ledges.forEach((s, i) => {
      s.x = s.home + this.spread * Math.sin(this._spreadT * (0.5 + i * 0.13) + i * 2) * (i === 2 ? 330 : 110)
      s.y = s.homeY + this.spread * Math.sin(this._spreadT * 0.9 + i) * 22
    })
    if (this.sinking) {
      if ((this.sinkT += dt) > 5.2) this.sinking = null
    } else if (wild && (this._wait -= dt) <= 0) {
      this._wait = 4
      this.sinking = pick(this.slabs)
      this.sinkT = 0
      Sfx.play('rumble', 0.8)
    }
  }

  paintBack(ctx) {
    glow(ctx, 960, 780, 800, '#ff9a70', 0.35)
    circle(ctx, 960, 800, 210, '#c9788a')
    for (let i = 0; i < 90; i++) circle(ctx, -400 + i * 397 % 2720, -200 + i * 211 % 520, 1.5 + i % 3, alpha('#ffffff', 0.25 + i % 4 * 0.1))
    for (let i = 0; i < 16; i++) { // rays behind the sun
      const a = Math.PI + i * Math.PI / 15
      poly(ctx, [960, 800, 960 + Math.cos(a - 0.03) * 1700, 800 + Math.sin(a - 0.03) * 1700, 960 + Math.cos(a + 0.03) * 1700, 800 + Math.sin(a + 0.03) * 1700], alpha('#fff0d0', 0.035))
    }
    for (const [x, y, s] of [[150, 520, 1], [1760, 430, 0.8], [620, 330, 0.5], [1330, 270, 0.4]]) { // far temples
      const c = mix('#2e2360', '#8a4a7e', 0.55 - s * 0.3)
      poly(ctx, [x - 160 * s, y, x + 160 * s, y, x + 60 * s, y + 70 * s, x + 10 * s, y + 140 * s, x - 70 * s, y + 60 * s], c)
      for (let i = 0; i < 4; i++) { ctx.fillStyle = c; ctx.fillRect(x - 100 * s + i * 62 * s, y - 100 * s, 18 * s, 100 * s) }
      ctx.fillRect(x - 118 * s, y - 116 * s, 236 * s, 18 * s)
      poly(ctx, [x - 130 * s, y - 112 * s, x, y - 175 * s, x + 130 * s, y - 112 * s], c)
    }
    for (let i = 0; i < 12; i++) puff(ctx, -350 + i * 240, 960 + i % 3 * 34, 1.7, '#6b4478')
  }
  drawBack(ctx, time) {
    for (const [v, y, s, c, n] of [[9, 250, 0.55, '#b0a0ff1c', 4], [20, 1010, 1.4, '#8a5c90', 9], [42, 1110, 1.8, '#b183a8', 8]]) {
      for (let i = 0; i < n; i++) puff(ctx, (i * 2900 / n + time * v) % 2900 - 490, y + (i * 37 % 50) + Math.sin(time * 0.7 + i) * 8, s, c)
    }
    if (this._dark > 0) { // the sky gets angry
      ctx.fillStyle = alpha('#14002a', this._dark)
      ctx.fillRect(-400, -200, 2720, 1500)
    }
  }
}
