// Damage. team = who attacks: "player" or "enemy".
// Everything hurtable has takeHit(dmg, kx, ky, fromX, fromY, part) -> true if it hurt. Enemies also have shapes().
import { Game } from './game.js'
import { Fx } from './fx.js'
import { Sfx } from '../audio.js'
import { clamp, limit, norm } from './util.js'
import { segDist, touches, touchesRect } from './world.js'

// How far along its way (0..1) an attack first touches something, 2 = never. touch(k) = does the way up to k touch it?
const meets = touch => {
  if (!touch(1)) return 2
  if (touch(0)) return 0
  let lo = 0, hi = 1
  for (let i = 0; i < 9; i++) { const k = (lo + hi) / 2; if (touch(k)) hi = k; else lo = k }
  return hi
}

export const Combat = {
  /** All targets a thick line touches, nearest first: [{target, mult, part, t, x, y, hx, hy}]; x, y = middle of the part, hx, hy = point of the hit.
   * The part that is met first counts; if the blow starts inside several, the one nearest to its middle. A blast takes the softest part, but never more than body damage. */
  find(ax, ay, bx, by, r, team, props = true, blast = false) {
    const w = Game.world, out = [], dx = bx - ax, dy = by - ay
    if (!w) return out
    for (const e of team === 'player' ? w.enemies : w.fighters) {
      if (e.gone || e.dead) continue
      const all = e.shapes()
      let at = null, t = 2, deep = 0
      for (const s of all) {
        const k = meets(q => touches(s, ax, ay, ax + dx * q, ay + dy * q, r))
        if (k > 1) continue
        const d = blast ? -(s.mult ?? 1) : segDist(s.x, s.y, s.x2 ?? s.x, s.y2 ?? s.y, ax, ay, ax, ay) - s.r
        if (!at || (blast ? d < deep : k < t || k === t && d < deep)) { at = s; t = k; deep = d }
      }
      if (!at) continue
      let mult = at.mult ?? 1, part = at.part ?? 'body'
      const hits = p => all.some(s => s.part === p && touches(s, ax, ay, bx, by, r))
      if (blast || team !== 'player' && r > 25 && hits('head') && hits('leg')) { mult = Math.min(mult, 1); part = 'body' } // a blow that covers all of him is no aimed hit
      const cx = ax + dx * t, cy = ay + dy * t, X = at.x2 ?? at.x, Y = at.y2 ?? at.y, lx = X - at.x, ly = Y - at.y, l = lx * lx + ly * ly
      const q = l ? clamp(((cx - at.x) * lx + (cy - at.y) * ly) / l, 0, 1) : 0, px = at.x + lx * q, py = at.y + ly * q
      const d = limit(cx - px, cy - py, at.r)
      out.push({ target: e, mult, part, t, x: team === 'player' ? (at.x + X) / 2 : e.x, y: team === 'player' ? (at.y + Y) / 2 : e.y - 46, hx: px + d.x, hy: py + d.y })
    }
    if (props) for (const list of [w.solids, w.crates]) for (const s of list) {
      if (!(s.hp > 0) || s.gone) continue
      const t = meets(q => touchesRect(s, ax, ay, ax + dx * q, ay + dy * q, r))
      if (t <= 1) out.push({ target: s, mult: 1, t, x: s.x + s.w / 2, y: s.y + s.h / 2 })
    }
    return out.sort((a, b) => a.t - b.t)
  },
  /** One found target takes the damage of the part that was hit, with number and sparks. */
  hurt(h, dmg, kx, ky, fx, fy) {
    const t = h.target
    dmg *= h.mult
    if (!t.takeHit(dmg, kx, ky, fx, fy, h.part)) return false
    if (!h.part) return true // a wall or a crate
    const crit = h.part === 'head' || h.part === 'weak', own = Game.world.fighters.includes(t)
    const fresh = Fx.damage(t, h.hx, h.hy, dmg, h.part, own)
    if (crit) {
      if (dmg >= 20) Fx.hitstop(0.06)
      Fx.burst(h.hx, h.hy, own ? '#ff4655' : '#ffd23f', fresh ? 12 : 3, { speed: 650, size: 7, life: 0.35, g: 300 })
      if (fresh) {
        if (!own) Game.arena.crits++
        Fx.ring(h.hx, h.hy, 60, '#ffffff', 0.2)
        Fx.flash(h.hx, h.hy, 30, '#fff0c0')
        Sfx.play('crit')
      }
    }
    return true
  },
  /** Hurts everything along a thick line, once each. Goes through walls: cut it with world.rayEnd() first. Returns the number hurt. */
  hitLine(ax, ay, bx, by, width, dmg, knock, team, from = { x: ax, y: ay }, blast = false) {
    let n = 0
    for (const h of this.find(ax, ay, bx, by, width / 2, team, true, blast)) {
      const d = norm(h.x - from.x, h.y - from.y)
      if (this.hurt(h, dmg, d.x * knock, d.y * knock, from.x, from.y)) n++
    }
    return n
  },
  hitCircle(x, y, r, dmg, knock, team, from = { x, y }, blast = false) { return this.hitLine(x, y, x, y, r * 2, dmg, knock, team, from, blast) },
  /** Boom with looks, sound and damage. */
  explode(x, y, r, dmg, team, color = '#ff8a3a') {
    if (dmg > 0) this.hitCircle(x, y, r, dmg, 900, team, { x, y }, true)
    Fx.flash(x, y, r * 1.5, '#ffe2a0', 0.16)
    Fx.ring(x, y, r * 1.25, color)
    Fx.burst(x, y, color, 22, { speed: r * 7, size: 9, life: 0.6 })
    Fx.smoke(x, y, '#40383f', 7, r * 0.45, r * 2)
    Fx.shake(clamp(r * 0.13, 6, 28))
    Sfx.play('explosion', 1, clamp(110 / r, 0.6, 1.4))
  },
}
