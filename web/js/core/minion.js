// Small helper enemy. x, y = middle of the feet. Override update(dt), draw(ctx), maybe shapes().
import { Game } from './game.js'
import { Combat } from './combat.js'
import { Fx } from './fx.js'
import { Sfx } from '../audio.js'
import { P, toward } from './util.js'

export class Minion {
  vx = 0; vy = 0; w = 36; h = 36
  hp = 20
  color = '#ff4040'
  contact = 10        // damage on touch
  flash = 0
  life = 25           // seconds
  gravity = 2200      // 0 = flies
  ghost = false       // true = goes through solids
  age = 0; gone = false; floor = null; wall = 0

  constructor(x, y, fields = {}) { Object.assign(this, { x, y }, fields) }
  /** Puts it into the world and returns it. */
  add() { Game.world.enemies.push(this); return this }
  update(dt) {}
  draw(ctx) {}
  aimPoint() { return P(this.x, this.y - this.h / 2) }
  shapes() { return [{ x: this.x, y: this.y - this.h / 2, r: Math.max(this.w, this.h) / 2 }] }
  step(dt) {
    this.age += dt
    this.flash = toward(this.flash, 0, dt * 8)
    if (this.age > this.life || this.y > 1300) return this.kill()
    this.update(dt)
    if (this.gone) return
    this.vy += this.gravity * dt
    if (this.ghost) { this.x += this.vx * dt; this.y += this.vy * dt } else Game.world.move(this, dt)
    if (this.contact > 0) for (const s of this.shapes()) Combat.hitLine(s.x, s.y, s.x2 ?? s.x, s.y2 ?? s.y, s.r * 2, this.contact, 500, 'enemy')
  }
  takeHit(dmg, kx, ky) {
    if (this.gone || dmg <= 0) return false
    this.hp -= dmg
    this.flash = 1
    this.vx += kx * 0.8
    this.vy += ky * 0.8
    Sfx.play('hit', 0.6)
    if (this.hp <= 0) this.kill()
    return true
  }
  kill() {
    if (this.gone) return
    this.gone = true
    const p = this.aimPoint()
    Fx.burst(p.x, p.y, this.color, 14, { speed: 420, size: 9 })
  }
}
