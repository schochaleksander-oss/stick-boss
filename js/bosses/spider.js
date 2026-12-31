// MAMA LONGLEGS: a big spider with eight walking legs in a moonlit attic. Stabs, webs, drops, eggs;
// phase 2 strings web lines, phase 3 is angry: swings on her thread and rains legs.
import { Game } from '../core/game.js'
import { Boss as Base } from '../core/boss.js'
import { Level as BaseLevel } from '../core/level.js'
import { Minion } from '../core/minion.js'
import { Combat } from '../core/combat.js'
import { Shot } from '../core/shot.js'
import { Fx } from '../core/fx.js'
import { Sfx } from '../audio.js'
import { P, TAU, alpha, box, circle, clamp, dist, ease, glow, lerp, line, mix, norm, pick, poly, polar, rnd, toward } from '../core/util.js'

const FLOOR = 880, CEIL = 130, LEFT = 120, RIGHT = 1800, HIGH = 140 // HIGH = body above its surface
const EDGE = '#0c0c14', SILK = '#e8ecff'
/** Surface normals: they point away from what she stands on. */
const NORMAL = { floor: P(0, -1), ceil: P(0, 1), left: P(1, 0), right: P(-1, 0), air: P(0, -1) }

export class Boss extends Base {
  maxHp = 2000
  x = 960; y = -300
  surf = 'air'
  face = -1
  thread = null   // anchor point while she hangs
  biting = 0      // damage on touch
  mouth = 0; curl = 0; bow = true
  legs = []
  goals = []      // per leg: a point it goes to instead of walking

  enter() {
    for (let i = 0; i < 8; i++) this.legs.push({ side: i < 4 ? -1 : 1, k: i % 4, x: this.x, y: this.y, from: null, to: null, t: 1 })
  }
  aimPoint() { return P(clamp(this.x, 160, 1760), clamp(this.y, 180, 850)) }
  shapes() {
    const a = this.abdomen()
    return [
      { x: this.x, y: this.y, r: 56, mult: 1.6, part: 'head', contact: this.biting },
      { x: a.x, y: a.y, r: 74, contact: this.biting },
      ...[1, 5, 0, 4].flatMap(i => { // the near legs
        const { hip, knee } = this.joints(i), l = this.legs[i]
        return [{ x: hip.x, y: hip.y, x2: knee.x, y2: knee.y, r: 10, mult: 0.7, part: 'leg' }, { x: knee.x, y: knee.y, x2: l.x, y2: l.y, r: 10, mult: 0.7, part: 'leg' }]
      }),
    ]
  }
  abdomen() {
    if (this.surf === 'air') return P(this.x, this.y - 86)
    if (this.surf === 'left' || this.surf === 'right') return P(this.x + NORMAL[this.surf].x * 14, this.y + 90)
    return P(this.x - this.face * 92, this.y + NORMAL[this.surf].y * 26)
  }

  // ---- legs ----
  update(dt) {
    const n = NORMAL[this.surf], tx = -n.y, ty = n.x, air = this.surf === 'air'
    this.legs.forEach((l, i) => {
      const goal = this.goals[i], s = l.side, k = l.k
      if (goal || air) {
        const wiggle = Math.sin(this.age * 5 + i * 1.3) * 16
        const g = goal || P(this.x + s * (lerp(80 + k * 38, 40, this.curl)), this.y + lerp(30 + (3 - k) * 36 + wiggle, -110 + k * 20, this.curl))
        const r = Math.min(1, dt * (goal ? 22 : 14))
        l.x = lerp(l.x, g.x, r); l.y = lerp(l.y, g.y, r); l.t = 1
        return
      }
      const reach = s * (90 + k * 62)
      const rest = P(clamp(this.x - n.x * HIGH + tx * reach, LEFT, RIGHT), clamp(this.y - n.y * HIGH + ty * reach, CEIL, FLOOR))
      if (l.t < 1) {
        l.t = Math.min(1, l.t + dt / 0.13)
        const lift = Math.sin(l.t * Math.PI) * 55
        l.x = lerp(l.from.x, rest.x, l.t) + n.x * lift
        l.y = lerp(l.from.y, rest.y, l.t) + n.y * lift
      } else {
        const off = dist(l, rest), busy = this.legs.some(o => o.t < 1 && (o.k + (o.side > 0)) % 2 !== (k + (s > 0)) % 2)
        if (off > 260) { l.x = rest.x; l.y = rest.y }
        else if (off > 55 && !busy) { l.from = P(l.x, l.y); l.t = 0 }
      }
    })
  }

  *walk(x, speed = 420) {
    x = clamp(x, 320, 1600)
    this.face = x < this.x ? -1 : 1
    yield* this.move(x, this.y, Math.abs(x - this.x) / speed, ease.io)
  }
  /** Zips up to the ceiling on a thread. */
  *climb() {
    if (this.surf === 'ceil') return
    this.surf = 'air'
    this.thread = P(this.x, CEIL)
    Sfx.play('web')
    yield* this.move(this.x, CEIL + HIGH, 0.45, ease.in)
    this.surf = 'ceil'
    this.thread = null
  }
  /** Runs up the nearer side wall and onto the ceiling. */
  *scale() {
    const d = this.x < 960 ? -1 : 1, x = d < 0 ? LEFT + HIGH : RIGHT - HIGH
    yield* this.move(x, this.y, Math.abs(x - this.x) / 900)
    this.surf = d < 0 ? 'left' : 'right'
    Sfx.play('step')
    yield* this.move(x, CEIL + HIGH + 40, 0.5)
    this.surf = 'ceil'
    yield* this.move(x, CEIL + HIGH, 0.1)
  }
  /** Down to the floor from wherever she is. */
  *land() {
    if (this.surf === 'floor') return
    this.surf = 'air'
    this.thread = P(this.x, CEIL)
    yield* this.move(clamp(this.x, 320, 1600), FLOOR - HIGH, 0.45, ease.io)
    this.surf = 'floor'
    this.thread = null
    this.thud()
  }
  thud(power = 10) {
    Fx.shake(power)
    Sfx.play('slam', 0.6, 1.3)
    Fx.smoke(this.x, FLOOR, '#c8c0e8', 8, 34, 300)
  }

  *intro() {
    this.thread = P(960, CEIL)
    this.y = -200
    yield* this.move(960, 420, 1.0, ease.out)
    Fx.text(this.x + 150, this.y - 60, 'YOO-HOO!', SILK, 46)
    this.goals[7] = P(this.x + 190, this.y - 110) // waves
    for (let i = 0; i < 4; i++) { this.goals[7] = P(this.x + 190 + (i % 2) * 60, this.y - 110); yield 0.12 }
    this.goals[7] = null
    yield* this.move(960, FLOOR - HIGH, 0.25, ease.in)
    this.surf = 'floor'
    this.thread = null
    this.thud(24)
    this.mouth = 1
    Sfx.play('boss_roar', 1, 1.4)
    Fx.ring(this.x, this.y, 420, this.color, 0.5)
    yield 0.55
    this.mouth = 0
  }

  // ---- attacks ----
  *attack() {
    const picks = ['stab', 'stab', 'webShot', 'drop', 'eggs']
    if (this.phase >= 2) picks.push('webLines', 'webLines', 'drop')
    if (this.phase === 3) picks.push('swing', 'swing', 'legRain', 'legRain')
    let next = pick(picks)
    if (next === this.last || next === 'eggs' && brood() >= 4 || next === 'webLines' && Game.world.enemies.some(e => e instanceof Web)) next = 'stab'
    this.last = next
    yield* this[next]()
    this.goals = []
    yield [0.6, 0.4, 0.25][this.phase - 1]
  }

  /** Walks up and stabs with one leg after the other. The circles show where. */
  *stab() {
    yield* this.land()
    const t = this.targetPos(true)
    yield* this.walk(t.x + (this.x > t.x ? 260 : -260), 380 + this.phase * 90)
    for (let i = 0; i < 1 + this.phase; i++) {
      const p = this.targetPos(), x = clamp(p.x, 160, 1760), y = Math.min(p.y + 30, FLOOR - 10)
      this.face = x < this.x ? -1 : 1
      const leg = this.face < 0 ? i % 2 : 4 + i % 2, wait = [0.6, 0.52, 0.45][this.phase - 1]
      Fx.warnCircle(x, y, 68, wait)
      Sfx.play('charge', 0.5, 1.8)
      this.goals[leg] = P(this.x + this.face * 90, this.y - 250)
      yield wait - 0.08
      this.goals[leg] = P(x, y)
      yield 0.09
      Combat.hitCircle(x, y, 72, 16, 700, 'enemy', P(this.x, this.y))
      Sfx.play('bite', 0.9, 0.8)
      Fx.shake(9)
      Fx.chunks(x, Math.min(y + 20, FLOOR), '#6a5a7a', 7, 380, 10)
      yield 0.28
      this.goals[leg] = null
    }
  }

  /** Spits sticky webs: they slow you down. */
  *webShot() {
    this.face = this.targetPos(true).x < this.x ? -1 : 1
    this.mouth = 1
    Sfx.play('charge', 0.8, 1.3)
    for (let i = 0; i < this.phase; i++) {
      const c = this.targetPos(), from = P(this.x + this.face * 30, this.y + 26), a = Math.atan2(c.y - from.y, c.x - from.x)
      for (const o of [-0.25, 0, 0.25]) Fx.warnLine(from.x, from.y, from.x + Math.cos(a + o) * 460, from.y + Math.sin(a + o) * 460, 22, 0.5, '#c8a0ff')
      yield 0.5
      Sfx.play('web')
      for (const o of [-0.25, 0, 0.25]) {
        const v = polar(a + o, 660 + this.phase * 60)
        Shot.spawn(from.x, from.y, v.x, v.y, {
          dmg: 9, knock: 250, r: 22, color: SILK, turn: false, life: 2.5, art: drawWebBall,
          onHit: f => { if (!f.blocking) f.slow?.(2.2) },
        })
      }
      yield 0.2
    }
    this.mouth = 0
  }

  /** Up to the ceiling, over the player, and down like a piano. */
  *drop() {
    for (let i = 0; i < (this.phase === 3 ? 2 : 1); i++) {
      if (this.surf === 'floor' && Math.random() < 0.5) yield* this.scale()
      else yield* this.climb()
      const t = this.targetPos()
      this.face = t.x < this.x ? -1 : 1
      yield* this.move(clamp(t.x, 260, 1660), CEIL + HIGH, clamp(Math.abs(t.x - this.x) / 1100, 0.15, 0.8))
      const x = clamp(this.targetPos().x, 220, 1700), wait = 0.7 - this.phase * 0.07
      yield* this.move(x, CEIL + HIGH, 0.15)
      Fx.warnLine(x, CEIL, x, FLOOR, 200, wait)
      Fx.warnCircle(x, FLOOR - 20, 150, wait)
      Sfx.play('warn')
      yield wait
      this.surf = 'air'
      this.thread = P(x, CEIL)
      this.biting = 22
      this.mouth = 1
      Sfx.play('whoosh', 1, 0.6)
      yield* this.move(x, FLOOR - 100, 0.22, ease.in)
      this.surf = 'floor'
      this.thread = null
      Combat.hitCircle(x, FLOOR - 30, 160, 24, 1000, 'enemy')
      this.thud(26)
      Fx.ring(x, FLOOR - 20, 280, this.color, 0.4)
      if (this.phase >= 2) for (const d of [-1, 1]) Shot.spawn(x + d * 80, FLOOR - 22, d * 620, 0, { dmg: 12, knock: 600, r: 22, life: 1.6, turn: false, reflect: false, art: drawWave })
      this.biting = 0
      this.mouth = 0
      yield 0.3
      yield* this.move(x, FLOOR - HIGH, 0.2)
      yield i ? 0.4 : 0.9 // squashed for a moment: hit her
    }
  }

  /** Lays egg sacs. Break them before they hatch. */
  *eggs() {
    yield* this.land()
    const n = Math.min(this.phase === 1 ? 2 : 3, 5 - brood())
    this.mouth = 1
    for (let i = 0; i < n; i++) {
      const a = this.abdomen()
      Sfx.play('pop', 0.9, 0.6)
      new Egg(a.x, a.y + 40, { vx: -this.face * rnd(60, 420) * (i % 2 ? -1 : 1), vy: rnd(-700, -450) }).add()
      yield 0.25
    }
    Fx.text(this.x, this.y - 130, pick(['MEET THE KIDS', 'SAY HELLO', 'DINNER, DARLINGS']), SILK, 36)
    this.mouth = 0
    yield 0.4
  }

  /** Strings webs across the room: they sting and slow. Shoot or punch them apart. */
  *webLines() {
    yield* this.climb()
    const t = this.targetPos(), d = t.x < 960 ? -1 : 1, x = clamp(t.x + (t.x < this.x ? 230 : -230), 320, 1600)
    const lines = [[d < 0 ? LEFT : RIGHT, 838, 960 + d * 60, 866], [x, CEIL, x + rnd(-120, 120), FLOOR]]
    if (this.phase === 3) lines.push([d < 0 ? RIGHT : LEFT, 560, 960 - d * 100, 842])
    for (const [ax, ay, bx, by] of lines) {
      Fx.warnLine(ax, ay, bx, by, 34, 0.8, '#c8a0ff')
      Sfx.play('web', 0.8)
      new Web(ax, ay, { x2: bx, y2: by }).add()
      yield 0.2
    }
    yield 0.4
    yield* this.land()
  }

  /** Swings across the room on her thread. Jump over her from a ledge, or get low on the far side. */
  *swing() {
    yield* this.climb()
    const d = this.x < 960 ? 1 : -1, ax = 960, len = 640, max = 1.1
    const at = a => P(ax + Math.sin(a) * len, CEIL + Math.cos(a) * len)
    const start = at(-d * max)
    this.surf = 'air'
    this.thread = P(ax, CEIL)
    this.face = d
    yield* this.move(start.x, start.y, 0.45)
    let prev = start
    for (let i = 1; i <= 8; i++) { const p = at(-d * max + d * 2 * max * i / 8); Fx.warnLine(prev.x, prev.y, p.x, p.y, 130, 0.75); prev = p }
    Sfx.play('warn')
    yield 0.75
    this.biting = 20
    this.mouth = 1
    for (let pass = 0; pass < 2; pass++) {
      const from = pass ? d * max : -d * max
      Sfx.play('whoosh', 1, 0.5)
      this.face = pass ? -d : d
      yield* this.over(1.05, t => { const p = at(lerp(from, -from, t)); this.x = p.x; this.y = p.y }, ease.io)
      yield 0.15
    }
    this.biting = 0
    this.mouth = 0
    yield* this.land()
  }

  /** From the ceiling: her legs come down in rows. Stand between. */
  *legRain() {
    yield* this.climb()
    this.mouth = 1
    for (let wave = 0; wave < 3; wave++) {
      const x = this.targetPos().x, xs = [x]
      for (let i = 0; i < 40 && xs.length < 5; i++) { const o = rnd(170, 1750); if (xs.every(q => Math.abs(q - o) > 190)) xs.push(o) }
      Sfx.play('warn', 0.8)
      for (const o of xs) Fx.warnLine(o, CEIL, o, FLOOR, 70, 0.65)
      yield 0.65
      Sfx.play('whoosh', 0.8, 1.4)
      for (const o of xs) Shot.spawn(o, CEIL - 100, 0, 1900, { dmg: 14, knock: 500, r: 24, turn: false, reflect: false, walls: false, pierce: 9, life: 0.5, art: drawSpike })
      yield 0.33
      Fx.shake(12)
      Sfx.play('slam', 0.5, 1.5)
      for (const o of xs) Fx.chunks(o, FLOOR - 8, '#6a5a7a', 5, 340, 10)
      yield 0.15
    }
    this.mouth = 0
    yield* this.land()
  }

  interrupt() {
    this.goals = []
    this.biting = this.mouth = 0
  }
  *phaseIn(phase) {
    yield* this.land()
    this.face = this.targetPos(true).x < this.x ? -1 : 1
    this.mouth = 1
    this.goals[0] = P(this.x - 260, this.y - 230)
    this.goals[4] = P(this.x + 260, this.y - 230)
    yield* super.phaseIn(phase)
    Fx.text(this.x, this.y - 160, phase === 2 ? 'WIPE YOUR FEET!' : "MAMA'S MAD!", '#ff8ad8', 54)
    for (let i = 0; i < 3; i++) { this.y -= 40; yield 0.1; this.y += 40; this.thud(14); yield 0.1 }
    this.goals = []
    this.mouth = 0
  }
  *death() {
    this.biting = 0
    this.surf = 'air'
    this.thread = null
    this.mouth = 1
    const x = this.x
    for (let i = 0; i < 10; i++) {
      this.x = x + (i % 2 ? 24 : -24)
      Combat.explode(this.x + rnd(-120, 120), this.y + rnd(-80, 80), 55, 0, 'player', this.color)
      yield 0.11
    }
    this.bow = false
    Fx.chunks(this.x, this.y - 80, '#ff5aa8', 12, 700, 20)
    Fx.text(this.x, this.y - 150, 'call... your mother...', SILK, 36)
    yield* this.over(0.5, t => { this.curl = t })
    yield* this.move(x, FLOOR - 70, 0.35, ease.in)
    this.thud(22)
    yield 0.8
    Combat.explode(this.x, this.y, 240, 0, 'player', this.color)
    for (let i = 0; i < 14; i++) Fx.text(this.x + rnd(-200, 200), this.y + rnd(-90, 60), '*', SILK, 30)
    this.hidden = true
    yield 0.8
  }

  // ---- looks ----
  get skin() { return mix(this.phase === 3 ? mix(this.color, '#e0306a', 0.45 + 0.25 * Math.sin(this.age * 9)) : this.color, '#ffffff', this.flash * 0.8) }
  joints(i) {
    const l = this.legs[i], n = NORMAL[this.surf], s = l.side
    const hip = P(this.x + s * 26 + -this.face * 22, this.y + 4), d = dist(hip, l)
    // stretches when it has to reach far
    const l1 = Math.max(150, d * 0.54), l2 = Math.max(165, d * 0.6)
    const a = Math.atan2(l.y - hip.y, l.x - hip.x), bend = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d || 1), -1, 1))
    const up = this.surf === 'air' ? P(s, -0.6) : P(n.x + s * Math.abs(n.y) * 0.4, n.y + s * Math.abs(n.x) * 0.4)
    const score = k => (k.x - hip.x) * up.x + (k.y - hip.y) * up.y
    const k1 = P(hip.x + Math.cos(a + bend) * l1, hip.y + Math.sin(a + bend) * l1)
    const k2 = P(hip.x + Math.cos(a - bend) * l1, hip.y + Math.sin(a - bend) * l1)
    return { hip, knee: score(k1) > score(k2) ? k1 : k2 }
  }
  drawLeg(ctx, i, color) {
    const l = this.legs[i], { hip, knee } = this.joints(i)
    const toe = norm(l.x - knee.x, l.y - knee.y), ankle = P(l.x - toe.x * 30, l.y - toe.y * 30)
    line(ctx, [hip.x, hip.y, knee.x, knee.y, ankle.x, ankle.y], EDGE, 25)
    line(ctx, [hip.x, hip.y, knee.x, knee.y, ankle.x, ankle.y], color, 16)
    poly(ctx, [ankle.x - toe.y * 9, ankle.y + toe.x * 9, l.x + toe.x * 6, l.y + toe.y * 6, ankle.x + toe.y * 9, ankle.y - toe.x * 9], '#2a1840', EDGE, 3)
    circle(ctx, knee.x, knee.y, 12, EDGE)
    circle(ctx, knee.x, knee.y, 8, mix(color, '#ffffff', 0.3))
  }
  draw(ctx) {
    const c = this.skin, a = this.abdomen(), t = this.targetPos(true), breathe = Math.sin(this.age * 2.6)
    if (this.thread) {
      line(ctx, [this.thread.x, this.thread.y - 40, a.x, a.y], alpha(SILK, 0.9), 5)
      glow(ctx, a.x, a.y - 80, 60, '#c8c0ff', 0.5)
    }
    if (this.phase === 3) glow(ctx, this.x, this.y, 320, '#ff2a70', 0.3 + 0.12 * Math.sin(this.age * 9))
    glow(ctx, this.x, this.y, 230, this.color, 0.22)
    const back = mix(c, '#140a28', 0.42)
    for (const i of [3, 7, 2, 6]) this.drawLeg(ctx, i, back)
    // abdomen with a skull-ish heart
    const rx = 90 + breathe * 3, ry = 76 - breathe * 2
    ctx.fillStyle = mix(c, '#140a28', 0.2)
    ctx.strokeStyle = EDGE; ctx.lineWidth = 5
    ctx.beginPath(); ctx.ellipse(a.x, a.y, rx, ry, this.surf === 'floor' || this.surf === 'ceil' ? this.face * 0.2 : 0, 0, TAU); ctx.fill(); ctx.stroke()
    circle(ctx, a.x - 34, a.y - 36, 17, alpha('#ffffff', 0.18))
    poly(ctx, [a.x, a.y + 30, a.x - 32, a.y - 6, a.x - 18, a.y - 26, a.x, a.y - 12, a.x + 18, a.y - 26, a.x + 32, a.y - 6], '#ff5aa8', EDGE, 4)
    for (const i of [1, 5, 0, 4]) if (!this.goals[i]) this.drawLeg(ctx, i, c)
    this.drawHead(ctx, c, t, breathe)
    for (const i of [1, 5, 0, 4, 7]) if (this.goals[i]) this.drawLeg(ctx, i, mix(c, '#ffffff', 0.2))
  }
  drawHead(ctx, c, t, breathe) {
    const { x } = this, y = this.y + breathe * 3, f = this.face, angry = this.phase - 1
    circle(ctx, x, y, 63, EDGE)
    circle(ctx, x, y, 58, c)
    // fangs
    const chew = Math.sin(this.age * 6) * 3 + this.mouth * 12
    if (this.mouth) { ctx.fillStyle = '#3a0c28'; ctx.beginPath(); ctx.ellipse(x + f * 12, y + 33, 24, 17, 0, 0, TAU); ctx.fill() }
    else line(ctx, [x + f * 12 - 22, y + 31, x + f * 12, y + 38 - angry * 8, x + f * 12 + 22, y + 31], EDGE, 5) // lipstick smile
    for (const s of [-1, 1]) {
      const bx = x + f * 12 + s * (18 + chew * 0.5)
      poly(ctx, [bx - 9, y + 38, bx + 9, y + 38, bx - s * 5, y + 66 + chew], '#fff6e8', EDGE, 3)
    }
    // eight eyes: two big ones with lashes and six beads
    const blink = this.age % 4.3 < 0.14, look = norm(t.x - x, t.y - y)
    for (const [ex, ey] of [[-44, -18], [44, -18], [-28, -42], [28, -42], [-9, -48], [9, -48]]) {
      circle(ctx, x + f * 8 + ex, y + ey, 8, EDGE)
      circle(ctx, x + f * 8 + ex + look.x * 2, y + ey + look.y * 2, 3.5, this.phase === 3 ? '#ff6050' : '#ffffff')
    }
    for (const s of [-1, 1]) {
      const ex = x + f * 14 + s * 22, ey = y - 5
      if (this.phase === 3) glow(ctx, ex, ey, 46, '#ff3050')
      circle(ctx, ex, ey, 22, EDGE)
      circle(ctx, ex, ey, 18, this.phase === 3 ? '#ffd0c0' : '#ffffff')
      if (this.dead) { line(ctx, [ex - 9, ey - 9, ex + 9, ey + 9], EDGE, 5); line(ctx, [ex + 9, ey - 9, ex - 9, ey + 9], EDGE, 5) }
      else if (blink) { circle(ctx, ex, ey, 18, c); line(ctx, [ex - 16, ey, ex + 16, ey], EDGE, 4) }
      else {
        circle(ctx, ex + look.x * 8, ey + look.y * 8, 9, '#1a0a24')
        circle(ctx, ex + look.x * 8 + 3, ey + look.y * 8 - 4, 3, '#ffffff')
      }
      line(ctx, [ex + s * 14, ey - 16, ex + s * 28, ey - 24], EDGE, 4) // lashes
      line(ctx, [ex + s * 18, ey - 7, ex + s * 31, ey - 9], EDGE, 4)
      if (angry) line(ctx, [ex - s * 18, ey - 20 + angry * 8, ex + s * 16, ey - 28], EDGE, 7)
      circle(ctx, x + f * 10 + s * 45, y + 22, 9, alpha('#ff5aa8', 0.55))
    }
    if (this.bow) {
      const bx = x - f * 24, by = y - 62 + Math.sin(this.age * 2.6 + 1) * 2
      for (const s of [-1, 1]) poly(ctx, [bx, by, bx + s * 40, by - 22, bx + s * 36, by + 18], '#ff5aa8', EDGE, 4)
      circle(ctx, bx, by, 11, EDGE)
      circle(ctx, bx, by, 8, '#ff9ac8')
    }
  }
}

const brood = () => Game.world.enemies.filter(e => !e.gone && (e instanceof Egg || e instanceof Baby)).length

/** An egg sac: hatches after a while. */
class Egg extends Minion {
  w = 46; h = 56; hp = 24; contact = 0; color = '#e8e0ff'
  update(dt) {
    if (this.floor) this.vx = toward(this.vx, 0, 900 * dt)
    this.x = clamp(this.x, LEFT + 30, RIGHT - 30)
    if (this.age > 3.5) {
      this.kill()
      Sfx.play('pop')
      new Baby(this.x, this.y).add()
    }
  }
  draw(ctx) {
    const shake = this.age > 2.4 ? Math.sin(this.age * 45) * 4 : 0, x = this.x + shake, y = this.y - 28
    glow(ctx, x, y, 56, '#c8a0ff', 0.35 + 0.4 * (this.age / 3.5))
    ctx.fillStyle = mix('#d8d0f4', '#ffffff', this.flash)
    ctx.strokeStyle = EDGE; ctx.lineWidth = 4
    ctx.beginPath(); ctx.ellipse(x, y, 23, 29, 0, 0, TAU); ctx.fill(); ctx.stroke()
    line(ctx, [x - 18, y - 12, x + 4, y + 2, x - 8, y + 24], '#a898d0', 3)
    line(ctx, [x + 17, y - 16, x + 3, y + 1, x + 20, y + 12], '#a898d0', 3)
    if (this.age > 2.4) for (const s of [-1, 1]) circle(ctx, x + s * 7, y - 6, 4, '#2a1040')
  }
}

/** A hopping spiderling. */
class Baby extends Minion {
  w = 40; h = 38; hp = 16; contact = 7; color = '#c080ff'; life = 14
  cool = 0.6
  update(dt) {
    this.cool -= dt
    if (this.floor) {
      this.vx = toward(this.vx, 0, 2000 * dt)
      const p = Game.world.players().sort((a, b) => dist(a, this) - dist(b, this))[0]
      if (p && this.cool <= 0) {
        this.cool = rnd(0.7, 1.2)
        this.vx = Math.sign(p.x - this.x) * rnd(220, 340)
        this.vy = p.y < this.y - 80 ? -900 : -520
      }
    }
    this.x = clamp(this.x, LEFT + 20, RIGHT - 20)
  }
  draw(ctx) {
    const x = this.x, y = this.y - 22, c = mix(this.color, '#ffffff', this.flash)
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const w = Math.sin(this.age * 14 + i * 2) * 4
      line(ctx, [x, y, x + s * (20 + i * 5), y - 14 + i * 8 + w, x + s * (26 + i * 6), this.y - 2], EDGE, 7)
    }
    circle(ctx, x, y, 21, EDGE)
    circle(ctx, x, y, 17, c)
    for (const s of [-1, 1]) {
      circle(ctx, x + s * 8, y - 2, 7, '#ffffff')
      circle(ctx, x + s * 8 + Math.sign(this.vx) * 2, y - 1, 3.5, '#1a0a24')
    }
    circle(ctx, x, y - 20, 6, '#ff5aa8')
  }
}

/** A sticky line from x, y to x2, y2. Armed after a moment. */
class Web extends Minion {
  hp = 14; contact = 0; gravity = 0; ghost = true; life = 11; color = SILK
  tick = 0.8
  shapes() { return [{ x: this.x, y: this.y, x2: this.x2, y2: this.y2, r: 9 }] }
  aimPoint() { return P((this.x + this.x2) / 2, (this.y + this.y2) / 2) }
  takeHit(dmg) { return super.takeHit(dmg, 0, 0) }
  update(dt) {
    if ((this.tick -= dt) > 0) return
    this.tick = 0.05
    for (const f of Game.world.players()) {
      const c = f.shape()
      if (Combat.find(this.x, this.y, this.x2, this.y2, 6, 'enemy', false).some(h => h.target === f)) {
        f.slow(0.6)
        if (f.takeHit(5, 0, -80, c.x, c.y + 40)) this.tick = 0.5
      }
    }
  }
  draw(ctx) {
    const live = this.age > 0.8, grow = Math.min(1, this.age / 0.5)
    const x2 = lerp(this.x, this.x2, grow), y2 = lerp(this.y, this.y2, grow)
    const n = norm(y2 - this.y, this.x - x2), pts = []
    for (let i = 0; i <= 14; i++) {
      const k = i / 14, w = Math.sin(this.age * 6 + i) * 3 * Math.sin(k * Math.PI)
      pts.push(lerp(this.x, x2, k) + n.x * w, lerp(this.y, y2, k) + n.y * w)
    }
    if (live) line(ctx, pts, alpha('#9a60ff', 0.35), 18)
    line(ctx, pts, EDGE, 9)
    line(ctx, pts, this.flash > 0.3 ? '#ff80c0' : alpha(SILK, live ? 1 : 0.5), 5)
    for (let i = 2; i < pts.length - 2; i += 4) line(ctx, [pts[i] - n.x * 13, pts[i + 1] - n.y * 13, pts[i] + n.x * 13, pts[i + 1] + n.y * 13], alpha(SILK, 0.8), 3)
  }
}

function drawWebBall(ctx, s) {
  glow(ctx, 0, 0, 60, '#c8a0ff', 0.7)
  circle(ctx, 0, 0, s.r, alpha(SILK, 0.45))
  const a = s.age * 8
  for (let i = 0; i < 4; i++) { const p = polar(a + i * TAU / 8, s.r + 6); line(ctx, [-p.x, -p.y, p.x, p.y], SILK, 3) }
  const ring = []
  for (let i = 0; i <= 8; i++) { const p = polar(a + i * TAU / 8, s.r * 0.65); ring.push(p.x, p.y) }
  line(ctx, ring, SILK, 3)
}
function drawWave(ctx, s) {
  const d = Math.sign(s.vx), h = 44 + 9 * Math.sin(s.age * 40)
  glow(ctx, 0, 0, 80, '#c080ff', 0.7)
  poly(ctx, [-56 * d, 22, -8 * d, 22 - h * 0.6, 22 * d, 22 - h, 28 * d, 22], '#d8b8ff', EDGE, 3)
}
function drawSpike(ctx, s) {
  const top = CEIL - s.y // the leg stays joined to the dark up there
  glow(ctx, 0, 0, 80, '#ff5aa8', 0.5)
  line(ctx, [0, top, 14, (top - 50) / 2, 0, -50], EDGE, 27)
  line(ctx, [0, top, 14, (top - 50) / 2, 0, -50], '#a45be0', 18)
  poly(ctx, [-17, -56, 17, -56, 0, 34], '#f0e4ff', EDGE, 4)
  circle(ctx, 14, (top - 50) / 2, 13, '#c890f0')
}

/** Moonlit attic full of webs. A plank swings in the middle on two ropes. */
export class Level extends BaseLevel {
  skyTop = '#141334'
  skyBottom = '#4d3a70'
  solidColor = '#1d1730'
  accent = '#9d86d8'
  ambient = 'dust'
  spawns = [P(230, 880), P(330, 880), P(1690, 880), P(1590, 880)]

  build() {
    this.addSolid(60, FLOOR, 1800, 300)
    this.addSolid(40, 60, 80, 860)
    this.addSolid(1800, 60, 80, 860)
    this.addLedge(190, 700, 300)
    this.addLedge(1430, 700, 300)
    this.plank = this.addLedge(790, 540, 340, 24, { color: '#6a4a3a', accent: '#c89a70' })
    // ropes on the plank's own layer, or they would slide against it
    this.plank.art = (ctx, p) => {
      for (const d of [30, p.w - 30]) line(ctx, [790 + d, CEIL, p.x + d, p.y], '#8a7458', 6)
      box(ctx, p.x, p.y, p.w, p.h, 8, p.color, EDGE, 4)
      box(ctx, p.x, p.y, p.w, 7, 4, p.accent)
    }
    this.addCrate(560, FLOOR)
    this.addCrate(1360, FLOOR)
    this.addCrate(1416, FLOOR)
  }
  update() { this.plank.x = 790 + Math.sin(this.time * 0.8) * 170 }
  paintBack(ctx) {
    // the round window and the moon
    glow(ctx, 960, 430, 700, '#a8b0ff', 0.55)
    circle(ctx, 960, 430, 270, '#2a2654')
    circle(ctx, 960, 430, 245, '#5a5a9a')
    circle(ctx, 1020, 380, 105, '#f0f0ff')
    for (const [x, y, r] of [[990, 350, 22], [1055, 400, 16], [1000, 430, 11]]) circle(ctx, x, y, r, '#d4d4f0')
    const frame = '#231d40'
    ctx.strokeStyle = frame; ctx.lineWidth = 16
    ctx.beginPath(); ctx.moveTo(960, 180); ctx.lineTo(960, 680); ctx.moveTo(710, 430); ctx.lineTo(1210, 430); ctx.stroke()
    ctx.beginPath(); ctx.arc(960, 430, 255, 0, TAU); ctx.lineWidth = 30; ctx.stroke()
    for (let x = -400; x < 2320; x += 190) { // wall boards
      ctx.fillStyle = alpha('#000000', 0.12)
      ctx.fillRect(x, -200, 6, 1500)
    }
    const wood = '#282044'
    for (const x of [260, 620, 1300, 1660]) { ctx.fillStyle = wood; ctx.fillRect(x - 22, -200, 44, 1300) }
    line(ctx, [-400, 380, 260, 130, 620, 380], wood, 30)
    line(ctx, [1300, 380, 1660, 130, 2320, 380], wood, 30)
    for (const [x, y] of [[430, 880], [1520, 880]]) { // old things under sheets
      poly(ctx, [x - 130, y, x - 100, y - 150, x - 30, y - 190, x + 40, y - 130, x + 110, y - 110, x + 140, y], '#322a50')
    }
    for (const [x, y, a] of [[120, 130, 0], [1800, 130, Math.PI / 2], [620, 130, 0], [1300, 130, Math.PI / 2], [-200, 500, 0]]) { // cobwebs
      for (let i = 0; i <= 4; i++) { const p = polar(a + i * Math.PI / 8, 260); line(ctx, [x, y, x + p.x, y + p.y], alpha(SILK, 0.14), 3) }
      for (let r = 60; r < 260; r += 48) {
        const pts = []
        for (let i = 0; i <= 8; i++) { const p = polar(a + i * Math.PI / 16, i % 2 ? r * 0.88 : r); pts.push(x + p.x, y + p.y) }
        line(ctx, pts, alpha(SILK, 0.14), 3)
      }
    }
  }
  drawBack(ctx, time) {
    box(ctx, 40, CEIL - 70, 1840, 70, 6, this.solidColor, EDGE, 5) // the roof beam: only a picture, weapons fall through it
    line(ctx, [40, CEIL - 6, 1880, CEIL - 6], this.accent, 7)
    for (let i = 0; i < 4; i++) { // lanterns
      const ax = [320, 620, 1300, 1600][i], s = Math.sin(time * 1.1 + i * 2) * 0.16, len = 170 + (i % 2) * 70
      const x = ax + Math.sin(s) * len, y = CEIL + Math.cos(s) * len
      line(ctx, [ax, CEIL, x, y], '#100c20', 4)
      glow(ctx, x, y + 18, 130, '#ffb050', 0.45 + 0.05 * Math.sin(time * 11 + i))
      box(ctx, x - 17, y, 34, 40, 9, '#ffcf70', '#100c20', 5)
    }
    for (let i = 0; i < 6; i++) { // little wrapped dinners on threads
      const x = [180, 470, 760, 1150, 1450, 1740][i], y = 200 + (i * 83 % 110), s = Math.sin(time * 0.8 + i * 1.7) * 14
      line(ctx, [x, CEIL, x + s, y], alpha(SILK, 0.3), 3)
      ctx.fillStyle = '#6d6494'
      ctx.beginPath(); ctx.ellipse(x + s, y + 30, 18, 34, -s * 0.02, 0, TAU); ctx.fill()
      for (let k = 0; k < 3; k++) line(ctx, [x + s - 15, y + 14 + k * 15, x + s + 15, y + 22 + k * 15], '#9a92c0', 3)
    }
  }
  drawFront(ctx, time) {
    for (let i = 0; i < 2; i++) { // moonlight shaft
      ctx.fillStyle = alpha('#c0c8ff', 0.035 + 0.012 * Math.sin(time * 0.7 + i))
      ctx.beginPath(); ctx.moveTo(830 + i * 120, 300); ctx.lineTo(900 + i * 150, 300); ctx.lineTo(640 + i * 330, 880); ctx.lineTo(420 + i * 330, 880); ctx.fill()
    }
  }
}
