// A weapon that lies, falls from the sky or is thrown. Players take it by touch with empty hands.
import { Game } from './game.js'
import { Combat } from './combat.js'
import { Fx } from './fx.js'
import { Sfx } from '../audio.js'
import { Weapons } from '../weapons.js'
import { glow, line, poly, toward } from './util.js'

export class Pickup {
  vx = 0; vy = 0; w = 44; h = 14; age = 0; rot = 0; spin = 0; gone = false; floor = null; wall = 0
  thrown = false
  _ground = 0; _noGrab = 0

  /** ammo null = full. chute = falls slowly. */
  static spawn(id, x, y, ammo = null, chute = false) {
    const p = Object.assign(new Pickup(), { id, x, y, ammo: ammo ?? Weapons.DATA[id].ammo, chute })
    if (chute) p.vy = 260
    Game.world.pickups.push(p)
    return p
  }
  throw(vx, vy) {
    this.thrown = true
    this._noGrab = 0.4
    this.vx = vx
    this.vy = vy
    this.spin = 25 * Math.sign(vx)
  }
  step(dt) {
    const w = Game.world
    this.age += dt
    this._noGrab -= dt
    if (!this.chute) this.vy += 2400 * dt
    w.move(this, dt, true)
    if (this.hitX) this.vx = this.hitX * -0.3
    if (this.floor) {
      this.chute = false
      if (this.hitY > 250) this.vy = this.hitY * -0.3
      this.vx = toward(this.vx, 0, 1800 * dt)
      this.spin = 0
      this.rot = toward(this.rot % Math.PI, 0, dt * 14)
      this._ground += dt
    }
    this.rot += this.spin * dt
    if (this.thrown) {
      if (Combat.hitCircle(this.x, this.y - 7, 24, 16, 500, 'player')) {
        this.thrown = false
        this.vx *= -0.25
        this.vy = this.vy * -0.25 - 350
        Fx.hitstop(0.04)
        Sfx.play('hit')
      } else if (Math.hypot(this.vx, this.vy) < 350) this.thrown = false
    }
    if (this._ground > 14 || this.y > 1300 || this.ammo <= 0 && this.age > 1.2) { this.gone = true; return }
    if (this.ammo > 0 && this._noGrab <= 0) for (const f of w.fighters) {
      if (!f.dead && !f.weapon && !f.blocking && Math.abs(f.x - this.x) < 38 && this.y > f.y - 104 && this.y < f.y + 14) {
        f.give(this.id, this.ammo)
        this.gone = true
        return
      }
    }
  }
  draw(ctx) {
    ctx.save()
    ctx.translate(this.x, this.y - 7)
    if (this._ground > 11) ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(this.age * 12))
    if (!this.thrown && this.ammo > 0) glow(ctx, 0, 0, 62, Weapons.DATA[this.id].color, 0.4 + 0.15 * Math.sin(this.age * 5))
    if (this.chute) {
      ctx.rotate(Math.sin(this.age * 2.2) * 0.12)
      line(ctx, [-14, 0, -28, -44], '#ffffffa0', 2)
      line(ctx, [14, 0, 28, -44], '#ffffffa0', 2)
      poly(ctx, [-34, -42, -27, -62, 0, -76, 27, -62, 34, -42, 12, -47, -12, -47], '#f2f2f7', '#0c0c14')
      poly(ctx, [-12, -47, -9, -73, 9, -73, 12, -47], '#e8483f')
    }
    ctx.rotate(this.rot)
    Weapons.draw(ctx, this.id, -14, 0, 0, 1)
    ctx.restore()
  }
}
