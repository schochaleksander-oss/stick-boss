// Damage. team = who attacks: "player" or "enemy".
// Everything hurtable has takeHit(dmg, kx, ky, fromX, fromY) -> true if it hurt. Enemies also have shapes().
import { Game } from './game.js'
import { Fx } from './fx.js'
import { Sfx } from '../audio.js'
import { clamp, norm } from './util.js'
import { touches, touchesRect } from './world.js'

export const Combat = {
  /** All targets a thick line touches: [{target, mult, x, y}] */
  find(ax, ay, bx, by, r, team, props = true) {
    const w = Game.world, out = []
    if (!w) return out
    if (team === 'player') {
      for (const e of w.enemies) {
        if (e.gone || e.dead) continue
        let mult = -1, at = null
        for (const s of e.shapes()) if (touches(s, ax, ay, bx, by, r)) if ((s.mult ?? 1) > mult) { mult = s.mult ?? 1; at = s }
        if (at) out.push({ target: e, mult, x: (at.x + (at.x2 ?? at.x)) / 2, y: (at.y + (at.y2 ?? at.y)) / 2 })
      }
    } else for (const f of w.fighters) if (!f.dead && touches(f.shape(), ax, ay, bx, by, r)) out.push({ target: f, mult: 1, x: f.x, y: f.y - 46 })
    if (props) for (const list of [w.solids, w.crates]) for (const s of list) {
      if (s.hp > 0 && !s.gone && touchesRect(s, ax, ay, bx, by, r)) out.push({ target: s, mult: 1, x: s.x + s.w / 2, y: s.y + s.h / 2 })
    }
    return out
  },
  /** Hurts everything along a thick line, once each. Goes through walls: cut it with world.rayEnd() first. Returns the number hurt. */
  hitLine(ax, ay, bx, by, width, dmg, knock, team, from = { x: ax, y: ay }) {
    let n = 0
    for (const h of this.find(ax, ay, bx, by, width / 2, team)) {
      const d = norm(h.x - from.x, h.y - from.y)
      if (h.target.takeHit(dmg * h.mult, d.x * knock, d.y * knock, from.x, from.y)) n++
    }
    return n
  },
  hitCircle(x, y, r, dmg, knock, team, from = { x, y }) { return this.hitLine(x, y, x, y, r * 2, dmg, knock, team, from) },
  /** Boom with looks, sound and damage. */
  explode(x, y, r, dmg, team, color = '#ff8a3a') {
    if (dmg > 0) this.hitCircle(x, y, r, dmg, 900, team)
    Fx.flash(x, y, r * 1.5, '#ffe2a0', 0.16)
    Fx.ring(x, y, r * 1.25, color)
    Fx.burst(x, y, color, 22, { speed: r * 7, size: 9, life: 0.6 })
    Fx.smoke(x, y, '#40383f', 7, r * 0.45, r * 2)
    Fx.shake(clamp(r * 0.13, 6, 28))
    Sfx.play('explosion', 1, clamp(110 / r, 0.6, 1.4))
  },
}
