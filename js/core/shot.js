// Anything that flies and hurts: Shot.spawn(x, y, vx, vy, {field: value, ...})
import { Game } from './game.js'
import { Combat } from './combat.js'
import { Fighter } from './fighter.js'
import { Fx } from './fx.js'
import { circle, clamp, dist, glow, line, norm, poly, rnd, wrap } from './util.js'

export class Shot {
  team = 'enemy'
  dmg = 10
  knock = 300
  r = 5
  color = '#ffd070'
  style = 'bullet'   // "bullet" (streak), "ball", "rocket"
  art = null         // (ctx, shot): draw it yourself around 0, 0; turned along the flight if `turn`
  turn = true
  gravity = 0
  life = 4
  bounces = 0
  pierce = 0
  homing = 0         // turn speed in rad/s to the nearest target
  explode = 0        // > 0: boom of this radius with `dmg`
  trail = false
  walls = true       // false = flies through the world
  reflect = true     // can be parried back
  onHit = null       // (target, shot) after damage
  onEnd = null       // (shot) when it stops at a wall, on a target or at the end of life
  age = 0; gone = false
  _done = new Set()

  static spawn(x, y, vx, vy, fields = {}) {
    const s = Object.assign(new Shot(), { x, y, vx, vy }, fields)
    Game.world.shots.push(s)
    return s
  }
  turnBack(aim) {
    const v = Math.max(Math.hypot(this.vx, this.vy) * 1.3, 700)
    Object.assign(this, { team: 'player', vx: aim.x * v, vy: aim.y * v, gravity: 0, dmg: this.dmg * 1.5, life: Math.max(this.life, this.age + 2) })
    this._done.clear()
  }

  step(dt) {
    const w = Game.world
    this.age += dt
    if (this.age > this.life) return this.end()
    this.vy += this.gravity * dt
    if (this.homing) {
      const t = this._nearest()
      if (t) {
        const v = Math.hypot(this.vx, this.vy), a = Math.atan2(this.vy, this.vx)
        const b = a + clamp(wrap(Math.atan2(t.y - this.y, t.x - this.x) - a), -this.homing * dt, this.homing * dt)
        this.vx = Math.cos(b) * v
        this.vy = Math.sin(b) * v
      }
    }
    const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt
    const wall = this.walls ? w.ray(this.x, this.y, nx, ny) : null
    const ex = wall ? wall.x : nx, ey = wall ? wall.y : ny
    const x0 = this.x, y0 = this.y
    for (const h of Combat.find(x0, y0, ex, ey, this.r, this.team, this.walls)) {
      const t = h.target
      if (this._done.has(t)) continue
      if (t instanceof Fighter && this.reflect && t.parrying(this.x, this.y)) {
        t.takeHit(0, 0, 0, this.x, this.y)
        return this.turnBack(t.input.aim)
      }
      this._done.add(t)
      const hx = this.x = x0 + (ex - x0) * h.t, hy = this.y = y0 + (ey - y0) * h.t
      const d = norm(this.vx, this.vy)
      if (!this.explode) Combat.hurt(h, this.dmg, d.x * this.knock, d.y * this.knock, hx - d.x * 30, hy - d.y * 30)
      this.onHit?.(t, this)
      Fx.burst(hx, hy, this.color, 6, { speed: 320, dir: Math.atan2(-d.y, -d.x), spread: 0.9, life: 0.3 })
      if (this.pierce-- > 0) continue
      return this.end()
    }
    if (wall) {
      if (this.bounces-- > 0 && (wall.nx || wall.ny)) {
        this.x = wall.x + wall.nx
        this.y = wall.y + wall.ny
        if (wall.nx) this.vx *= -0.85
        else this.vy *= -0.85
        Fx.burst(this.x, this.y, this.color, 4, { speed: 200, size: 5, life: 0.25 })
        return
      }
      this.x = wall.x
      this.y = wall.y
      Fx.burst(wall.x, wall.y, this.color, 5, { speed: 300, dir: Math.atan2(wall.ny, wall.nx), spread: 1, life: 0.3 })
      return this.end()
    }
    this.x = nx
    this.y = ny
    if (nx < -500 || nx > 2420 || ny < -900 || ny > 1500) this.gone = true
    if (this.trail && Math.random() < dt * 40) Fx.smoke(nx, ny, '#8a8690', 1, this.r * 1.4, 20)
  }
  end() {
    if (this.gone) return
    this.gone = true
    if (this.explode) Combat.explode(this.x, this.y, this.explode, this.dmg, this.team)
    this.onEnd?.(this)
  }
  _nearest() {
    let best = null
    const all = this.team === 'player' ? Game.world.enemies.map(e => e.aimPoint()) : Game.world.players().map(f => f.center())
    for (const p of all) if (!best || dist(p, this) < dist(best, this)) best = p
    return best
  }

  draw(ctx) {
    ctx.save()
    ctx.translate(this.x, this.y)
    if (this.turn) ctx.rotate(Math.atan2(this.vy, this.vx))
    const r = this.r
    if (this.art) this.art(ctx, this)
    else if (this.style === 'ball') {
      glow(ctx, 0, 0, r * 3.2, this.color)
      circle(ctx, 0, 0, r, this.color)
      circle(ctx, 0, 0, r * 0.55, '#ffffff')
    } else if (this.style === 'rocket') {
      poly(ctx, [-2.4 * r, -r, r, -r, 2.6 * r, 0, r, r, -2.4 * r, r], '#d8dde6', '#0c0c14')
      poly(ctx, [r, -r, 2.6 * r, 0, r, r], '#e8483f')
      glow(ctx, -3 * r, 0, r * rnd(3, 4.5), '#ff9a3a')
      circle(ctx, -3 * r, 0, r * rnd(0.6, 1), '#ffe0a0')
    } else {
      const l = Math.min(this.age, 0.022) * Math.hypot(this.vx, this.vy)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.45
      line(ctx, [-l - 1, 0, 0, 0], this.color, r * 2)
      ctx.globalAlpha = 1
      line(ctx, [-l * 0.5 - 1, 0, 0, 0], '#fff4d8', r)
      glow(ctx, 0, 0, r * 5, this.color, 0.7)
    }
    ctx.restore()
  }
}
