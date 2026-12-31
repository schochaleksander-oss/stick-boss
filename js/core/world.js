// One running level: all things in it, simple box physics, rays.
// A body stands at x, y = middle of its feet, with w, h, vx, vy.
import { clamp } from './util.js'
import { Fx } from './fx.js'

export class World {
  time = 0
  solids = []     // Solid: x, y = top left corner
  crates = []
  fighters = []
  enemies = []    // the boss and all minions
  shots = []
  pickups = []
  ragdolls = []
  timers = []
  level = null
  boss = null

  /** Run fn after some game seconds. */
  later(seconds, fn) { this.timers.push({ t: seconds, fn }) }
  players() { return this.fighters.filter(f => !f.dead) }

  step(dt) {
    this.time += dt
    for (const t of [...this.timers]) if ((t.t -= dt) <= 0) { this.timers.splice(this.timers.indexOf(t), 1); t.fn() }
    this.level.step(dt)
    for (const e of [...this.enemies]) if (!e.gone) e.step(dt)
    this._carry()
    for (const s of this.solids) s.step(dt)
    for (const list of [this.crates, this.fighters, this.shots, this.pickups, this.ragdolls]) for (const o of [...list]) if (!o.gone) o.step(dt)
    for (const key of ['solids', 'crates', 'enemies', 'shots', 'pickups', 'ragdolls']) {
      const list = this[key]
      if (list.some(o => o.gone)) this[key] = list.filter(o => !o.gone)
    }
    Fx.step(dt)
  }

  // Whoever stands on a moved solid goes with it.
  _carry() {
    for (const s of this.solids) {
      const dx = s.x - s.px, dy = s.y - s.py
      if (dx || dy) for (const list of [this.fighters, this.enemies, this.crates.map(c => c.b), this.pickups]) for (const b of list) {
        if (b.floor === s) { b.x += dx; b.y += dy }
      }
      s.px = s.x
      s.py = s.y
    }
  }

  /** Moves a body by its speed and stops it at solids. Sets floor (Solid or null), wall (-1, 0, 1), hitX, hitY (speed before the stop). */
  move(b, dt, skipCrates = false) {
    b.floor = null
    b.wall = 0
    b.hitX = b.hitY = 0
    const all = skipCrates ? this.solids : this.solids.concat(this.crates)
    const hw = b.w / 2
    // stuck inside (a block moved into it): out by the short way
    for (const s of all) {
      if (s.b === b || s.gone || s.oneway) continue
      const r = s.x + s.w - (b.x - hw), l = b.x + hw - s.x, u = b.y - s.y, d = s.y + s.h - (b.y - b.h)
      const m = Math.min(l, r, u, d)
      if (m <= 0.5) continue
      if (m === u) b.y = s.y; else if (m === l) b.x = s.x - hw; else if (m === r) b.x = s.x + s.w + hw; else b.y = s.y + s.h + b.h
    }
    b.x += b.vx * dt
    for (const s of all) {
      if (s.b === b || s.gone || s.oneway || b.y <= s.y + 0.6 || b.y - b.h >= s.y + s.h - 0.01) continue
      if (b.x + hw > s.x && b.x - hw < s.x + s.w) {
        const right = b.x < s.x + s.w / 2
        b.x = right ? s.x - hw : s.x + s.w + hw
        b.wall = right ? 1 : -1
        if (b.vx * b.wall > 0) {
          b.hitX = b.vx
          if (s.push) s.push(b.vx)
          b.vx = 0
        }
      } else if (b.x + hw > s.x - 1 && b.x - hw < s.x + s.w + 1) b.wall = b.x < s.x + s.w / 2 ? 1 : -1
    }
    const before = b.y
    b.y += b.vy * dt
    for (const s of all) {
      if (s.b === b || s.gone || b.x + hw <= s.x + 0.01 || b.x - hw >= s.x + s.w - 0.01) continue
      if (b.vy >= 0 && before <= s.y + (s.oneway ? 1.5 : 14) && b.y >= s.y - 0.01) {
        if (s.oneway && b.drop > 0) continue
        b.y = s.y
        b.floor = s
        if (b.vy > 0) b.hitY = b.vy
        b.vy = 0
      } else if (!s.oneway && b.vy < 0 && b.y - b.h < s.y + s.h && b.y > s.y + s.h * 0.5) {
        b.y = s.y + s.h + b.h
        b.hitY = b.vy
        b.vy = 0
      }
    }
  }

  /** First solid on the way or null: {x, y, nx, ny, t, solid}. oneway = ledges count too, when hit from above. */
  ray(ax, ay, bx, by, oneway = false) {
    let best = null
    const dx = bx - ax, dy = by - ay
    for (const list of [this.solids, this.crates]) for (const s of list) {
      if (s.gone || s.oneway && (!oneway || dy <= 0 || ay > s.y + 1)) continue
      let t0 = 0, t1 = 1, nx = 0, ny = 0
      if (dx) {
        const a = (s.x - ax) / dx, b = (s.x + s.w - ax) / dx
        if (Math.min(a, b) > t0) { t0 = Math.min(a, b); nx = -Math.sign(dx); ny = 0 }
        t1 = Math.min(t1, Math.max(a, b))
      } else if (ax < s.x || ax > s.x + s.w) continue
      if (dy) {
        const a = (s.y - ay) / dy, b = (s.y + s.h - ay) / dy
        if (Math.min(a, b) > t0) { t0 = Math.min(a, b); nx = 0; ny = -Math.sign(dy) }
        t1 = Math.min(t1, Math.max(a, b))
      } else if (ay < s.y || ay > s.y + s.h) continue
      if (t0 <= t1 && (!best || t0 < best.t)) best = { t: t0, nx, ny, solid: s, x: ax + dx * t0, y: ay + dy * t0 }
    }
    return best
  }
  /** End point of a ray: the wall or the full way. */
  rayEnd(ax, ay, bx, by, oneway = false) { return this.ray(ax, ay, bx, by, oneway) || { x: bx, y: by } }
  /** y of the ground under a point, or null over a pit. */
  groundY(x, y, far = 1200) { const h = this.ray(x, y, x, y + far, true); return h ? h.y : null }
}

// ---- shapes: a hurt shape is {x, y, r} (ball) or {x, y, x2, y2, r} (thick line) ----
const pointSeg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
  const t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0
  return Math.hypot(px - ax - dx * t, py - ay - dy * t)
}
const cross = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
/** Distance of two line pieces. */
export function segDist(a, b, c, d, e, f, g, h) {
  if (cross(a, b, c, d, e, f) * cross(a, b, c, d, g, h) < 0 && cross(e, f, g, h, a, b) * cross(e, f, g, h, c, d) < 0) return 0
  return Math.min(pointSeg(a, b, e, f, g, h), pointSeg(c, d, e, f, g, h), pointSeg(e, f, a, b, c, d), pointSeg(g, h, a, b, c, d))
}
export const touches = (s, ax, ay, bx, by, r) => segDist(s.x, s.y, s.x2 ?? s.x, s.y2 ?? s.y, ax, ay, bx, by) <= s.r + r
/** Thick line against a box. */
export function touchesRect(s, ax, ay, bx, by, r) {
  const x = s.x, y = s.y, X = x + s.w, Y = y + s.h
  if (ax >= x && ax <= X && ay >= y && ay <= Y || bx >= x && bx <= X && by >= y && by <= Y) return true
  return Math.min(segDist(ax, ay, bx, by, x, y, X, y), segDist(ax, ay, bx, by, X, y, X, Y), segDist(ax, ay, bx, by, X, Y, x, Y), segDist(ax, ay, bx, by, x, Y, x, y)) <= r
}
