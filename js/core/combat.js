// Damage. team = who attacks: "player" or "enemy".
// Everything hurtable has takeHit(dmg, kx, ky, fromX, fromY, part) -> true if it hurt. Enemies also have shapes().
import { Game } from './game.js'
import { Fx } from './fx.js'
import { Sfx } from '../audio.js'
import { clamp, limit, norm } from './util.js'
import { touches, touchesRect } from './world.js'

const HEAD_HIT = 1.4, LEG_HIT = 0.7 // players; bosses have their own numbers in shapes()

// Where the attack met a shape, for sparks and numbers.
const contact = (s, ax, ay, bx, by) => {
  const x = (s.x + (s.x2 ?? s.x)) / 2, y = (s.y + (s.y2 ?? s.y)) / 2, dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
  const t = l ? clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1) : 0
  const d = limit(ax + dx * t - x, ay + dy * t - y, s.r + Math.hypot((s.x2 ?? s.x) - s.x, (s.y2 ?? s.y) - s.y) / 2)
  return { x, y, hx: x + d.x, hy: y + d.y }
}

export const Combat = {
  /** All targets a thick line touches: [{target, mult, part, x, y, hx, hy}]; x, y = middle of the part, hx, hy = point of the hit. */
  find(ax, ay, bx, by, r, team, props = true) {
    const w = Game.world, out = []
    if (!w) return out
    if (team === 'player') {
      for (const e of w.enemies) {
        if (e.gone || e.dead) continue
        let mult = -1, at = null // the best part it touches counts
        for (const s of e.shapes()) if (touches(s, ax, ay, bx, by, r)) if ((s.mult ?? 1) > mult) { mult = s.mult ?? 1; at = s }
        if (at) out.push({ target: e, mult, part: at.part ?? 'body', ...contact(at, ax, ay, bx, by) })
      }
    } else for (const f of w.fighters) {
      const s = f.shape()
      if (f.dead || !touches(s, ax, ay, bx, by, r)) continue
      const head = touches(f.headShape(), ax, ay, bx, by, r), legs = touches(f.legShape(), ax, ay, bx, by, r)
      const part = head === legs ? 'body' : head ? 'head' : 'leg' // a big blow that covers all of him is a body hit
      out.push({ target: f, mult: part === 'head' ? HEAD_HIT : part === 'leg' ? LEG_HIT : 1, part, ...contact(s, ax, ay, bx, by), x: f.x, y: f.y - 46 })
    }
    if (props) for (const list of [w.solids, w.crates]) for (const s of list) {
      if (s.hp > 0 && !s.gone && touchesRect(s, ax, ay, bx, by, r)) out.push({ target: s, mult: 1, x: s.x + s.w / 2, y: s.y + s.h / 2 })
    }
    return out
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
    for (const h of this.find(ax, ay, bx, by, width / 2, team)) {
      const d = norm(h.x - from.x, h.y - from.y)
      if (blast && h.part) { h.mult = Math.min(h.mult, 1); h.part = 'body' } // a blast is no aimed shot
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
