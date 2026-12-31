// A wobbly stick figure. Joints chase a pose on springs, so everything lags and swings.
// Set the fields each step, then call step(dt, feetX, feetY). Used by players and stick-man bosses.
import { P, TAU, clamp, circle, lerp, lerpP, limit, mix, polar, rnd, toward } from './util.js'
import { Weapons } from '../weapons.js'

export const HIP = 0, NECK = 1, HEAD = 2, HAND_F = 3, HAND_B = 4, FOOT_F = 5, FOOT_B = 6

export class Rig {
  k = 1            // size, 1 = 92 px tall
  color = '#ffffff'
  width = 9
  vx = 0; vy = 0
  grounded = true
  aim = P(1, 0)
  blocking = false
  crouch = 0       // 0..1
  wall = 0         // -1 / 1 while sliding on a wall
  weapon = ''      // id, drawn in the front hand
  flash = 0        // 1 = white, fades by itself
  alpha = 1
  hidden = false
  stiffness = 700  // lower = looser
  damping = 26
  lean = 9         // how far a run bends the body forward
  limp = 0         // seconds without any strength: tumbles and lies down
  turn = 0         // whole body turned, rad
  handGoal = [null, null] // hand targets {x, y} relative to the feet, for boss attacks
  extra = null     // (ctx, rig): draw more on top (eyes, crown) in world coordinates
  pos = []         // 7 joints, world coordinates
  vel = Array.from({ length: 7 }, () => P(0, 0))
  _last = null; _phase = 0; _time = rnd(10); _punch = [0, 0]; _dir = P(1, 0); _arm = 0; _swing = 0; _swingLen = 0.2; _kick = 0; _spin = 0; _flip = 0; _flipDir = 1

  get face() { return this.aim.x < 0 ? -1 : 1 }
  punch(dir, time = 0.13) { this._dir = dir; this._punch[this._arm] = time; this._arm = 1 - this._arm }
  swing(time = 0.2) { this._swing = this._swingLen = time }
  recoil(amount) { this._kick = Math.min(this._kick + amount, 1.5); this.push(-this.aim.x * amount * 260, -this.aim.y * amount * 260) }
  /** Knocked over: spins through the air, limbs loose. */
  tumble(time, spin) { this.limp = Math.max(this.limp, time); this._spin = spin; this._flip = 0 }
  /** One somersault. */
  flip(dir) { this._flip = 1; this._flipDir = dir }
  /** Shoves the upper body. */
  push(x, y) {
    for (const [i, m] of [[HEAD, 1.3], [NECK, 1], [HAND_F, 0.7], [HAND_B, 0.7], [HIP, 0.4]]) { this.vel[i].x += x * m; this.vel[i].y += y * m }
  }
  weaponAngle() {
    let a = Math.atan2(this.aim.y, this.aim.x)
    if (this._swing > 0) a += this.face * lerp(-2, 1.3, 1 - this._swing * this._swing / (this._swingLen * this._swingLen))
    else if (this.weapon && Weapons.DATA[this.weapon].kind === 'melee') a -= this.face * 0.7
    return a - this.face * this._kick * 0.25
  }

  step(dt, fx, fy) {
    this._time += dt
    this._turning(dt)
    const goal = this._pose(fx, fy, dt), p = this.pos, v = this.vel, k = this.k
    if (!this._last || Math.hypot(this._last.x - fx, this._last.y - fy) > 250 * k) {
      this.pos = goal
      for (const s of v) s.x = s.y = 0
    } else {
      const mx = (fx - this._last.x) * 0.82, my = (fy - this._last.y) * 0.82
      for (let i = 0; i < 7; i++) {
        let stiff = this.stiffness * (i >= FOOT_F && this.grounded ? 2.4 : 1), damp = this.damping * (i >= FOOT_F && this.grounded ? 1.6 : 1)
        if (this.limp > 0) { stiff *= 0.45; damp *= 0.5 } else if (this._flip > 0) { stiff *= 3; damp *= 1.5 }
        if (i === HAND_F && (this._punch[0] > 0 || this._swing > 0) || i === HAND_B && this._punch[1] > 0) { stiff *= 6; damp *= 2.2 }
        v[i].x += ((goal[i].x - p[i].x) * stiff - v[i].x * damp) * dt
        v[i].y += ((goal[i].y - p[i].y) * stiff - v[i].y * damp) * dt
        p[i].x += v[i].x * dt + mx
        p[i].y += v[i].y * dt + my
      }
      // The head stays near the neck however hard it is hit.
      const n = limit(p[NECK].x - p[HIP].x, p[NECK].y - p[HIP].y, 42 * k)
      p[NECK].x = p[HIP].x + n.x; p[NECK].y = p[HIP].y + n.y
      const h = limit(p[HEAD].x - p[NECK].x, p[HEAD].y - p[NECK].y, 20 * k)
      p[HEAD].x = p[NECK].x + h.x; p[HEAD].y = p[NECK].y + h.y
    }
    this._last = P(fx, fy)
    this._punch[0] -= dt
    this._punch[1] -= dt
    this._swing -= dt
    this._kick = toward(this._kick, 0, dt * 6)
    this.flash = toward(this.flash, 0, dt * 7)
  }

  _turning(dt) {
    this.limp = Math.max(0, this.limp - dt)
    if (this.limp > 0) {
      if (this.grounded) this.turn = toward(this.turn, Math.sign(this.turn || this._spin || 1) * TAU / 4, dt * 14)
      else this.turn = (this.turn + this._spin * dt) % TAU
    } else if (this._flip > 0) {
      this._flip = Math.max(0, this._flip - dt / 0.38)
      this.turn = this._flipDir * TAU * (1 - this._flip)
      if (this._flip === 0) this.turn = 0
    } else if (this.turn) { // back on the feet, the short way
      this.turn = toward(this.turn, Math.abs(this.turn) > TAU / 2 ? Math.sign(this.turn) * TAU : 0, dt * 13)
      if (Math.abs(this.turn) >= TAU) this.turn = 0
    }
  }

  _pose(fx, fy, dt) {
    const f = this.face, t = this._time, c = this.crouch, aim = this.aim, sin = Math.sin, cos = Math.cos
    const run = clamp(Math.abs(this.vx) / (430 * Math.max(this.k, 0.4)), 0, 1), dir = Math.sign(this.vx)
    this._phase += dt * Math.abs(this.vx) / (15 * this.k)
    const ph = this._phase
    const hip = P(-f, -38 + c * 14), neck = P(run * dir * this.lean, -69 + c * 20)
    let a, b
    if (this.grounded) {
      const m = Math.min(run * 3, 1)
      a = P(lerp(10, cos(ph) * 24 * dir, m), lerp(0, -Math.max(0, -sin(ph)) * 17, m))
      b = P(lerp(-10, -cos(ph) * 24 * dir, m), lerp(0, -Math.max(0, sin(ph)) * 17, m))
      hip.y += Math.abs(sin(ph)) * 4 * run + sin(t * 2.6) * 1.2 * (1 - run)
      neck.y += Math.abs(sin(ph)) * 3 * run + sin(t * 2.6 - 0.6) * 1.8 * (1 - run)
    } else if (this.wall) {
      a = P(this.wall * 13, -4)
      b = P(this.wall * 13, -22)
      neck.x = -this.wall * 8
    } else {
      const up = clamp(-this.vy / 800, -1, 1)
      a = P(f * 12, -16 - up * 6)
      b = P(-f * 14, -2 + up * 6)
      neck.x += clamp(this.vx * 0.012, -9, 9)
    }
    const head = P(neck.x + f * 2, neck.y - 13), chest = P(neck.x, neck.y + 7)
    let hf = P(chest.x + aim.x * 21 + f * 3, chest.y + aim.y * 21 + 6 + sin(t * 2.6) * 1.5)
    let hb = P(chest.x + aim.x * 15 - f * 5, chest.y + aim.y * 15 + 9 - sin(t * 2.6) * 1.5)
    if (this.weapon) {
      const w = polar(this.weaponAngle()), r = 24 - this._kick * 12
      hf = P(chest.x + w.x * r, chest.y + w.y * r)
      hb = Weapons.DATA[this.weapon].two ? P(chest.x + w.x * (r + 14), chest.y + w.y * (r + 14) + 3) : P(chest.x + w.x * 13, chest.y + w.y * 13 + 5)
    } else if (!this.blocking && this.grounded) {
      const s = cos(ph) * 13 * run * dir
      hf.x -= s
      hb.x += s
    }
    if (this.blocking) {
      hf = P(chest.x + aim.x * 21 - aim.y * 9, chest.y + aim.y * 21 + aim.x * 9)
      hb = P(chest.x + aim.x * 21 + aim.y * 9, chest.y + aim.y * 21 - aim.x * 9)
    }
    if (this._punch[0] > 0) hf = P(chest.x + this._dir.x * 46, chest.y + this._dir.y * 46)
    if (this._punch[1] > 0) hb = P(chest.x + this._dir.x * 46, chest.y + this._dir.y * 46)
    if (this.turn) {
      const c0 = cos(this.turn), s0 = sin(this.turn)
      for (const q of [hip, neck, head, hf, hb, a, b]) {
        const x = q.x, y = q.y + 44
        q.x = x * c0 - y * s0
        q.y = x * s0 + y * c0 - 44
        if (this.grounded) q.y = Math.min(q.y + (this.limp > 0 ? 36 : 0), -3)
      }
    }
    const out = [hip, neck, head, hf, hb, a, b].map(q => P(fx + q.x * this.k, fy + q.y * this.k))
    const [g, h] = this.handGoal
    if (g) out[HAND_F] = P(fx + g.x, fy + g.y)
    if (h) out[HAND_B] = P(fx + h.x, fy + h.y)
    return out
  }

  /** Chains of the body: back arm, back leg, spine, front leg, front arm. */
  limbs() {
    const p = this.pos, f = this.face, k = this.k, sh = lerpP(p[NECK], p[HIP], 0.18)
    return [
      [sh, bend(sh, p[HAND_B], 19 * k, -f), p[HAND_B]],
      [p[HIP], bend(p[HIP], p[FOOT_B], 21 * k, f), p[FOOT_B]],
      [p[HIP], p[NECK], p[HEAD]],
      [p[HIP], bend(p[HIP], p[FOOT_F], 21 * k, f), p[FOOT_F]],
      [sh, bend(sh, p[HAND_F], 19 * k, -f), p[HAND_F]],
    ]
  }

  /** Hurt shapes, exactly the drawn body: head, spine, arms and legs. */
  shapes(head, limb) {
    if (!this._last) return []
    const l = this.limbs(), p = this.pos, r = this.width * this.k * 0.59 + 1
    return [
      { x: p[HEAD].x, y: p[HEAD].y, r: 13 * this.k + 1, mult: head, part: 'head' },
      { x: p[HIP].x, y: p[HIP].y, x2: p[NECK].x, y2: p[NECK].y, r },
      ...[[0, 'arm'], [1, 'leg'], [3, 'leg'], [4, 'arm']].flatMap(([i, part]) => [0, 1].map(j => ({ x: l[i][j].x, y: l[i][j].y, x2: l[i][j + 1].x, y2: l[i][j + 1].y, r, mult: limb, part }))),
    ]
  }

  draw(ctx) {
    if (!this._last || this.hidden || this.alpha <= 0) return
    const c = mix(this.color, '#ffffff', this.flash), k = this.k, h = this.pos[HAND_F]
    ctx.globalAlpha = this.alpha
    drawBody(ctx, this.limbs(), this.pos[HEAD], 13 * k, this.width * k, c)
    if (this.weapon) {
      Weapons.draw(ctx, this.weapon, h.x, h.y, this.weaponAngle(), k)
      circle(ctx, h.x, h.y, this.width * 0.62 * k, c)
    }
    if (this.extra) this.extra(ctx, this)
    ctx.globalAlpha = 1
  }
}

// Knee or elbow point.
function bend(a, b, len, side) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, len * len - d * d / 4))
  return P((a.x + b.x) / 2 + dy / d * h * side, (a.y + b.y) / 2 - dx / d * h * side)
}

export function drawBody(ctx, chains, head, headR, w, color) {
  ctx.lineCap = ctx.lineJoin = 'round'
  const path = c => {
    ctx.moveTo(c[0].x, c[0].y)
    for (let j = 1; j < c.length; j++) ctx.lineTo(c[j].x, c[j].y)
  }
  // thin dark edge first, so the figure reads on every background
  ctx.strokeStyle = '#0c0c14'
  ctx.lineWidth = w * 1.18 + 2
  ctx.beginPath()
  for (const c of chains) path(c)
  ctx.stroke()
  circle(ctx, head.x, head.y, headR + 1 + w * 0.09, '#0c0c14')
  ctx.lineWidth = w
  for (const [from, to, col] of [[0, 2, mix(color, '#000000', 0.24)], [2, 5, color]]) {
    ctx.strokeStyle = col
    ctx.beginPath()
    for (let i = from; i < to; i++) path(chains[i])
    ctx.stroke()
  }
  circle(ctx, head.x, head.y, headR, mix(color, '#000000', 0.2))
  circle(ctx, head.x - headR * 0.1, head.y - headR * 0.12, headR * 0.86, color)
  // light from the upper left
  const o = w * 0.18
  ctx.strokeStyle = mix(color, '#ffffff', 0.24)
  ctx.lineWidth = w * 0.42
  ctx.translate(-o, -o)
  ctx.beginPath()
  path(chains[2].slice(0, 2)) // not into the head
  path(chains[3])
  path(chains[4])
  ctx.stroke()
  ctx.translate(o, o)
  ctx.fillStyle = mix(color, '#ffffff', 0.55)
  ctx.beginPath(); ctx.ellipse(head.x - headR * 0.36, head.y - headR * 0.42, headR * 0.34, headR * 0.2, -0.75, 0, TAU); ctx.fill()
}
