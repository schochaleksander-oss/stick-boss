// A player. x, y is between the feet; center() is the chest.
import { Game } from './game.js'
import { Combat } from './combat.js'
import { Fx } from './fx.js'
import { Sfx } from '../audio.js'
import { Weapons } from '../weapons.js'
import { Input } from './input.js'
import { Rig, HEAD, HIP, FOOT_F, FOOT_B } from './rig.js'
import { Pickup } from './pickup.js'
import { Ragdoll } from './ragdoll.js'
import { P, TAU, alpha, glow, limit, mix, norm, rnd, toward } from './util.js'

const SPEED = 460, GRAVITY = 2150, JUMP = 940, PARRY = 0.22
const SHIELD = 0.8, RECHARGE = 1.8 // seconds the shield holds, seconds until it is back
export const MAX_HP = 100

export class Fighter {
  w = 30; h = 88; vx = 0; vy = 0
  hp = MAX_HP
  lives = 3
  dead = false
  weapon = ''
  ammo = 0
  guard = 1        // shield: full = ready, runs down while up, then fills again
  blocking = false
  frozen = false   // no control (a boss holds it, ...)
  age = 0
  god = false      // tests
  floor = null; wall = 0; drop = 0
  _invul = 0; _coyote = 0; _buffer = 0; _cool = 0; _blockTime = 0; _wantBlock = false; _airJump = true; _wallLock = 0; _stun = 0; _slow = 0; _leg = 0; _burn = 0; _wasFloor = true; _empty = 0

  constructor(index, color, device) {
    this.index = index
    this.color = color
    this.input = new Input(device)
    this.rig = new Rig()
    this.rig.color = color
    Object.assign(this.rig, { width: 8, stiffness: 420, damping: 15, lean: 17 })
  }

  center() { return P(this.x, this.y - 58) }
  shape() { return { x: this.x, y: this.y - 15, x2: this.x, y2: this.y - 73, r: 15 } }
  /** Head and legs follow the drawn body, also while he tumbles. */
  headShape() { const h = this.rig.pos[HEAD]; return h ? { x: h.x, y: h.y, r: 13 } : { x: this.x, y: this.y - 82, r: 13 } }
  legShape() {
    const p = this.rig.pos, h = p[HIP]
    return h ? { x: h.x, y: h.y + 10, x2: (p[FOOT_F].x + p[FOOT_B].x) / 2, y2: (p[FOOT_F].y + p[FOOT_B].y) / 2, r: 8 } : { x: this.x, y: this.y - 28, r: 8 }
  }
  safe(s) { this._invul = Math.max(this._invul, s) }
  /** Slowed for a while (ice, webs). */
  slow(s) { this._slow = Math.max(this._slow, s) }
  stun(s) { this._stun = Math.max(this._stun, s) }
  /** On fire: a little damage for a while. */
  burn(s) { this._burn = Math.max(this._burn, s) }
  covers(x, y) { const c = this.center(), d = norm(x - c.x, y - c.y); return this.input.aim.x * d.x + this.input.aim.y * d.y > -0.2 }
  parrying(x, y) { return this.blocking && this._blockTime < PARRY && this.covers(x, y) }

  give(id, ammo = Weapons.DATA[id].ammo) {
    this.weapon = id
    this.ammo = ammo
    this._cool = 0.12
    this._empty = 0
    Sfx.play('pickup')
    Fx.text(this.x, this.y - 118, Weapons.DATA[id].name, '#ffffff', 26)
  }

  step(dt) {
    if (this.dead) return
    this.age += dt
    this.input.poll(this, dt)
    for (const t of ['_invul', '_coyote', '_buffer', '_cool', '_wallLock', '_stun', '_slow', '_leg', '_burn', 'drop']) this[t] = Math.max(0, this[t] - dt)
    const control = !this.frozen && this._stun <= 0
    this._move(dt, control)
    this._block(dt, control)
    if (control && !this.blocking) this._attack(dt)
    if (this._burn > 0) {
      if (!this.god) this.hp -= 7 * dt
      if (Math.random() < dt * 25) Fx.burst(this.x + rnd(-10, 10), this.y - rnd(70), '#ff8a2a', 1, { speed: 120, spread: 0.7, size: 9, g: -300 })
      if (this.hp <= 0) return this.die(0, -300)
    }
    const r = this.rig
    r.vx = this.vx
    r.vy = this.vy
    r.grounded = !!this.floor
    r.aim = this.input.aim
    r.blocking = this.blocking
    r.weapon = this.weapon
    r.crouch = this.input.down && control && this.floor ? 0.8 : 0
    r.alpha = this._invul > 0.4 && this.age % 0.16 < 0.08 ? 0.45 : 1
    r.color = this._slow > 0 ? mix(this.color, '#9ad8ff', 0.55) : this.color
    r.step(dt, this.x, this.y)
  }

  _move(dt, control) {
    const i = this.input, floor = this.floor, w = Game.world
    const x = control ? i.move : 0
    const top = SPEED * (this._slow > 0 ? 0.5 : this._leg > 0 ? 0.7 : 1) * (this.blocking ? 0.55 : 1)
    if (this._wallLock <= 0) {
      let rate = floor ? (x ? 4300 : 3000) * (floor.friction ?? 1) : x ? 2700 : 450
      if (Math.abs(this.vx) > top && Math.sign(this.vx) === Math.sign(x)) rate *= 0.3 // keep the speed of knock-backs and wall jumps
      this.vx = toward(this.vx, x * top, rate * dt)
    }
    if (floor) this._coyote = 0.1
    if (floor || this.wall) this._airJump = true
    if (control && i.jumpPressed) this._buffer = 0.12
    const wall = floor ? 0 : this.wall
    this.rig.wall = wall && Math.sign(x) === wall && this.vy > -100 ? wall : 0
    if (this._buffer > 0 && i.down && floor?.oneway) {
      this._buffer = 0
      this.drop = 0.2
      this.y += 4
    } else if (this._buffer > 0 && this._coyote > 0) {
      this._jump(-JUMP)
      Fx.smoke(this.x, this.y, '#ffffff', 3, 12, 80)
    } else if (this._buffer > 0 && wall) {
      this._jump(-JUMP * 0.94)
      this.vx = -wall * 600
      this._wallLock = 0.14
      Fx.smoke(this.x + wall * 15, this.y - 30, '#ffffff', 3, 12, 80)
    } else if (this._buffer > 0 && this._airJump && control) {
      this._airJump = false
      this._jump(-JUMP * 0.92)
      this.rig.flip(Math.sign(x || this.input.aim.x) || 1)
      Fx.ring(this.x, this.y, 46, '#ffffff', 0.25)
      Fx.smoke(this.x, this.y, '#ffffff', 5, 12, 140)
    }
    if (this.vy < 0 && !i.jump && this._stun <= 0) this.vy += GRAVITY * 1.1 * dt // short hop
    this.vy = Math.min(this.vy + GRAVITY * dt * (i.down && control ? 1.5 : 1), 1500)
    if (this.rig.wall) this.vy = Math.min(this.vy, 220)
    w.move(this, dt)
    if (this.floor && !this._wasFloor) {
      const fall = this.hitY
      if (fall > 500) {
        Fx.smoke(this.x, this.y, '#ffffff', 4, 12, 110)
        Sfx.play('land', 0.6)
      }
      this.rig.push(0, Math.min(fall * 0.35, 380))
    }
    this._wasFloor = !!this.floor
  }
  _jump(v) {
    this.vy = v
    this._buffer = this._coyote = 0
    Sfx.play('jump', 0.6)
  }

  _block(dt, control) {
    const held = control && this.input.block, pressed = held && !this._wantBlock
    this._wantBlock = held
    const want = this.blocking ? held : pressed && this.guard >= 1
    if (pressed && !want) Sfx.play('empty', 0.4)
    if (want && !this.blocking) {
      this._blockTime = 0
      Sfx.play('block', 0.4, 1.4)
    }
    this.blocking = want
    if (want) {
      this._blockTime += dt
      this.guard -= dt / SHIELD
      if (this.guard <= 0) this._lower()
    } else if (this.guard < 1) {
      this.guard = Math.min(1, this.guard + dt / RECHARGE)
      if (this.guard === 1) Fx.ring(this.x, this.y - 56, 40, '#a6dcff', 0.2)
    }
  }
  _lower() {
    this.guard = 0
    this.blocking = false
  }

  _attack(dt) {
    const i = this.input, a = i.aim, c = this.center()
    if (i.throwPressed && this.weapon) return this.throwWeapon()
    if (!this.weapon) {
      if (!i.attack || this._cool > 0) return
      this._cool = 0.2
      this.rig.punch(a)
      this.vx += a.x * 240
      this.vy += a.y * 110
      Sfx.play('swing', 0.5)
      const x = c.x + a.x * 38, y = c.y + a.y * 38
      if (Combat.hitCircle(x, y, 34, 9, 560, 'player', c)) {
        Fx.flash(x + a.x * 12, y + a.y * 12, 24)
        Fx.hitstop(0.035)
        Sfx.play('punch')
      }
      return
    }
    const w = Weapons.DATA[this.weapon]
    if (this.ammo <= 0) { // empty: holding attack a moment throws it
      this._empty = i.attack ? this._empty + dt : 0
      if (this._empty > 0.25) this.throwWeapon()
      return
    }
    if (this._cool > 0 || !i.attack) return
    this._cool = w.rate
    this.ammo--
    if (w.kind === 'melee') {
      this.rig.swing(Math.min(w.rate * 0.8, 0.22))
      this.vx += a.x * (w.lunge ?? 200)
      this.vy += a.y * 0.4 * (w.lunge ?? 200)
    } else {
      this.rig.recoil(w.recoil ?? 0.4)
      const kick = (w.kick ?? 60) * (this.floor ? 1.2 : 1.8) // guns push you around, most in the air
      this.vx -= a.x * kick
      this.vy -= a.y * kick
    }
    Weapons.use(this.weapon, c.x, c.y, a, 'player', this)
    if (this.ammo <= 0) Sfx.play('empty', 0.7)
  }
  throwWeapon() {
    const a = this.input.aim, c = this.center()
    const p = Pickup.spawn(this.weapon, c.x + a.x * 30, c.y + a.y * 30, this.ammo)
    p.throw(a.x * 1500 + this.vx * 0.4, a.y * 1500 + this.vy * 0.4)
    this.rig.punch(a)
    this.weapon = ''
    this._cool = 0.15
    Sfx.play('throw')
  }

  takeHit(dmg, kx, ky, fx, fy, part = 'body') {
    if (this.dead || this._invul > 0) return false
    const a = this.input.aim
    if (this.blocking && this.covers(fx, fy)) {
      const x = this.x + a.x * 24, y = this.y - 58 + a.y * 24
      if (this._blockTime < PARRY) {
        Fx.text(this.x, this.y - 108, 'PARRY', '#a8e4ff', 34)
        Fx.ring(x, y, 70, '#a8e4ff', 0.25)
        Fx.hitstop(0.06)
        Sfx.play('parry')
        this.guard = 1
        this._invul = 0.3
        return false
      }
      this.guard -= dmg / 60
      this.vx += kx * 0.35
      this.vy += ky * 0.35
      this.rig.push(kx * 0.3, ky * 0.3)
      Fx.burst(x, y, '#bfe0ff', 6, { speed: 300 })
      Sfx.play('block')
      this._invul = 0.15
      if (this.guard <= 0) {
        this._lower()
        Fx.text(this.x, this.y - 108, 'SHIELD BROKEN', '#ff8070', 30)
      }
      return false
    }
    if (!this.god) this.hp -= dmg
    kx *= 1.2
    ky = ky * 1.2 - 90
    this.vx = this.vx * 0.3 + kx
    this.vy = this.vy * 0.3 + ky
    this.rig.push(kx * 0.8, ky * 0.8)
    // a heavy hit knocks the strength out of him for a moment
    const down = dmg >= 14 ? Math.min(0.28 + dmg * 0.008, 0.55) + (part === 'head' ? 0.12 : 0) : 0
    if (part === 'leg') this._leg = 0.9 // limps
    if (down) this.rig.tumble(down, (Math.sign(kx) || 1) * (9 + dmg * 0.25))
    this.rig.flash = 1
    this._invul = 0.35 + down * 1.3
    this.stun(Math.max(0.12, down * 0.8))
    Fx.burst(this.x, this.y - 58, this.color, 12, { speed: 450, dir: Math.atan2(ky, kx), spread: 0.9, size: 9 })
    Fx.shake(4 + dmg * 0.3)
    Fx.hitstop(0.04)
    Sfx.play('hurt')
    if (this.hp <= 0) this.die(kx, ky)
    return true
  }

  /** Death by the level (lava, pit): ignores blocking and safe time. */
  die(kx = 0, ky = -600) {
    if (this.dead) return
    this.dead = true
    this.hp = 0
    this.lives--
    this.blocking = false
    if (this.weapon) {
      const p = Pickup.spawn(this.weapon, this.x, this.y - 58, this.ammo)
      p.vx = kx * 0.5
      p.vy = ky * 0.5
      this.weapon = ''
    }
    const k = limit(kx, ky, 1200)
    Ragdoll.fromRig(this.rig, k.x, k.y)
    Fx.burst(this.x, this.y - 58, this.color, 30, { speed: 700, size: 12, life: 0.8 })
    Fx.shake(16)
    Fx.slowmo(0.25)
    Sfx.play('ko')
    Game.arena.onDied(this)
  }
  respawn(x, y) {
    this.rig.limp = this.rig.turn = 0
    Object.assign(this, { x, y, vx: 0, vy: 0, hp: MAX_HP, guard: 1, _burn: 0, _slow: 0, _leg: 0, _stun: 0, _invul: 0, frozen: false, dead: false })
    this.safe(2)
    Fx.ring(x, y - 58, 120, this.color)
    Sfx.play('teleport', 0.6)
  }

  draw(ctx) {
    if (this.dead) return
    glow(ctx, this.x, this.y - 50, 95, this.color, 0.22)
    this.rig.draw(ctx)
    if (this.blocking) {
      const a = Math.atan2(this.input.aim.y, this.input.aim.x), fresh = this._blockTime < PARRY
      ctx.strokeStyle = alpha(fresh ? '#ffffff' : '#a6dcff', fresh ? 1 : 0.35 + this.guard * 0.6)
      ctx.lineWidth = 6
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(this.x, this.y - 56, 42, a - 0.9, a + 0.9); ctx.stroke()
      glow(ctx, this.x + Math.cos(a) * 40, this.y - 56 + Math.sin(a) * 40, 50, '#a6dcff', fresh ? 0.9 : 0.4)
    }
    // whose is it, when several play
    if (Game.players.length > 1) {
      ctx.fillStyle = this.color
      const y = this.y - 126
      ctx.beginPath(); ctx.moveTo(this.x - 9, y); ctx.lineTo(this.x + 9, y); ctx.lineTo(this.x, y + 11); ctx.fill()
    }
  }
}
