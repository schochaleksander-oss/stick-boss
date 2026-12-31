// A dead stick figure: loose points joined by sticks, bouncing on the world.
import { Game } from './game.js'
import { drawBody } from './rig.js'
import { TAU, clamp, darker, lerpP, limit, polar, rnd } from './util.js'

export class Ragdoll {
  life = 3.5; gone = false
  static fromRig(rig, kx, ky) {
    if (!rig.pos.length) return null
    const r = new Ragdoll()
    r.color = darker(rig.color, 0.15)
    r.w = rig.width * rig.k
    r.head = 13 * rig.k
    r.chains = rig.limbs().map(c => c.map(p => { const v = polar(rnd(TAU), 220), m = rnd(0.6, 1.3); return { x: p.x, y: p.y, vx: kx * m + v.x, vy: ky * m + v.y } }))
    r.len = r.chains.map(c => c.slice(1).map((p, i) => Math.hypot(p.x - c[i].x, p.y - c[i].y)))
    Game.world.ragdolls.push(r)
    return r
  }
  step(dt) {
    if ((this.life -= dt) <= 0) { this.gone = true; return }
    const c = this.chains, set = (p, q) => { p.x = q.x; p.y = q.y }
    for (const p of c.flat()) {
      p.ox = p.x; p.oy = p.y
      p.vy += 2100 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
    }
    for (let n = 0; n < 4; n++) {
      c.forEach((ch, j) => this.len[j].forEach((len, i) => {
        const a = ch[i], b = ch[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - len) / d / 2
        a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f
      }))
      const hip = { x: (c[1][0].x + c[2][0].x + c[3][0].x) / 3, y: (c[1][0].y + c[2][0].y + c[3][0].y) / 3 }
      set(c[1][0], hip); set(c[2][0], hip); set(c[3][0], hip)
      const sh = lerpP(c[2][1], hip, 0.18)
      set(c[0][0], sh); set(c[4][0], sh)
    }
    for (const p of c.flat()) {
      const h = Game.world.ray(p.ox, p.oy, p.x, p.y + this.w / 2, true)
      let k = 0.998
      if (h && (h.nx || h.ny)) {
        p.x = h.x + h.nx * this.w * 0.55
        p.y = h.y + h.ny * this.w * 0.55
        k = 0.9
      }
      const v = limit((p.x - p.ox) / dt * k, (p.y - p.oy) / dt * k, 2600)
      p.vx = v.x
      p.vy = v.y
    }
  }
  draw(ctx) {
    ctx.globalAlpha = clamp(this.life * 1.5, 0, 1)
    drawBody(ctx, this.chains, this.chains[2][2], this.head, this.w, this.color)
    ctx.globalAlpha = 1
  }
}
