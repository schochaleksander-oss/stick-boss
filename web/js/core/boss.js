// Base of all bosses. Attacks are generators: `yield 0.4` waits 0.4 s, `yield* this.move(...)` moves and waits.
// A phase change or death just drops the running generator, so an attack can be cut at any yield.
import { Game } from './game.js'
import { Combat } from './combat.js'
import { Fx } from './fx.js'
import { Sfx } from '../audio.js'
import { P, dist, ease, lerp, pick, rnd, toward } from './util.js'

export class Boss {
  x = 960; y = 540; vx = 0; vy = 0
  w = 60; h = 100     // only for world.move()
  floor = null; wall = 0
  maxHp = 1000        // for one player; the arena scales it
  hp = 1000
  phase = 1
  phaseAt = [0.66, 0.33] // hp share where phase 2, 3, .. start
  color = '#ff0000'
  flash = 0           // 1 right after a hit; draw white with mix(color, '#ffffff', this.flash)
  invulnerable = true
  fighting = false
  dead = false        // hp is gone, the death show runs
  gone = false
  hidden = false
  age = 0
  _runs = []          // [{gen, wait}], first = main
  _lastTarget = P(960, 700); _hurtSound = 0; _tink = 0

  // ---- override these ----
  /** Place the boss for its entrance. Runs once. */
  enter() {}
  /** The entrance, up to about 2.5 s; the name is on the screen. */
  *intro() { yield 1 }
  /** One attack, then return. Called again and again. Look at this.phase. */
  *attack() { yield 1 }
  /** An attack was cut: put limbs, beams and flags back to normal. */
  interrupt() {}
  /** Show between phases; the boss can't be hurt meanwhile. */
  *phaseIn(phase) {
    const p = this.aimPoint()
    Sfx.play('boss_roar')
    Fx.shake(20)
    Fx.ring(p.x, p.y, 500, this.color, 0.6)
    yield 1
  }
  /** Death show. The arena waits for it, then shows the win. */
  *death() {
    for (let i = 0; i < 7; i++) {
      const p = this.aimPoint()
      Combat.explode(p.x + rnd(-90, 90), p.y + rnd(-90, 90), 80, 0, 'player', this.color)
      yield 0.16
    }
    const p = this.aimPoint()
    Combat.explode(p.x, p.y, 240, 0, 'player', this.color)
    this.hidden = true
    yield 0.8
  }
  /** Every step, also in the intro and while dying. Move limbs, gravity, .. here. */
  update(dt) {}
  /** Hurt shapes in world coordinates: {x, y, r} or {x, y, x2, y2, r}, plus mult (damage factor, 0 = armour), part ('head', 'weak', 'arm', 'leg', 'tail'; none = body), contact (damage on touch). */
  shapes() { return [{ x: this.x, y: this.y, r: 60 }] }
  /** Where bots, touch aim and homing shots aim. */
  aimPoint() { return P(this.x, this.y) }
  draw(ctx) {}
  /** Behind solids. */
  drawBack(ctx) {}

  // ---- tools for attacks ----
  /** Calls fn(eased 0..1) every step for some seconds. */
  *over(seconds, fn, e = ease.lin) {
    let t = 0
    while (t < seconds) { t += Game.dt; fn(e(Math.min(1, t / seconds))); yield 0 }
  }
  /** Moves the boss (or any object with x, y) to a point. */
  *move(x, y, seconds, e = ease.io, o = this) {
    const a = o.x, b = o.y
    yield* this.over(seconds, t => { o.x = lerp(a, x, t); o.y = lerp(b, y, t) }, e)
  }
  /** Runs another generator next to the attack. It is cut off with the attack too. */
  also(gen) { this._runs.push({ gen, wait: 0 }) }
  /** A living player or null. */
  target(nearest = false) {
    const all = Game.world.players()
    if (!all.length) return null
    return nearest ? all.reduce((a, b) => dist(b, this) < dist(a, this) ? b : a) : pick(all)
  }
  /** A living player's chest, or the last place one was seen. Never null. */
  targetPos(nearest = false) {
    const p = this.target(nearest)
    if (p) this._lastTarget = p.center()
    return this._lastTarget
  }

  // ---- machinery ----
  run(gen) { this._runs = [{ gen, wait: 0, main: true }] }
  begin() {
    this.fighting = true
    this.invulnerable = false
    this.run(this._loop())
  }
  *_loop() { for (;;) { yield* this.attack(); yield 0.05 } }

  step(dt) {
    this.age += dt
    this.flash = toward(this.flash, 0, dt * 8)
    this._hurtSound -= dt
    this._tink -= dt
    // Done here, never inside takeHit: an attack may be running further up.
    if (this.fighting && !this.dead && !this.invulnerable) {
      if (this.hp <= 0) {
        this.dead = true
        this._cut()
        this.run(this._finish())
      } else if (this.phase <= this.phaseAt.length && this.hp <= this.maxHp * this.phaseAt[this.phase - 1]) {
        this.hp = this.maxHp * this.phaseAt[this.phase - 1]
        this.phase++
        this._cut()
        this.run(this._nextPhase())
      }
    }
    const runs = this._runs
    for (const r of runs) {
      if (runs !== this._runs) break // replaced meanwhile
      r.wait -= dt
      if (r.wait > 0) continue
      const n = r.gen.next()
      if (n.done) r.done = true
      else r.wait = Math.max(0, r.wait) + (n.value || 0)
    }
    this._runs = this._runs.filter(r => !r.done)
    this.update(dt)
    if (this.fighting && !this.dead) for (const s of this.shapes()) {
      if (s.contact) Combat.hitLine(s.x, s.y, s.x2 ?? s.x, s.y2 ?? s.y, s.r * 1.8, s.contact, 700, 'enemy', P((s.x + (s.x2 ?? s.x)) / 2, (s.y + (s.y2 ?? s.y)) / 2))
    }
  }
  _cut() {
    this.invulnerable = true
    this._runs = []
    this.interrupt()
    Fx.clearWarnings()
    for (const s of Game.world.shots) if (s.team === 'enemy') s.gone = true
  }
  *_nextPhase() {
    Fx.hitstop(0.1)
    yield* this.phaseIn(this.phase)
    this.invulnerable = false
    yield* this._loop()
  }
  *_finish() {
    Fx.hitstop(0.18)
    Fx.slowmo(1.2, 0.35)
    Sfx.play('boss_die')
    for (const e of Game.world.enemies) if (e !== this) e.kill()
    yield* this.death()
    Game.arena.won()
  }

  takeHit(dmg, kx = 0, ky = 0) {
    if (this.dead || this.hp <= 0 || this.invulnerable) return false
    if (dmg <= 0) { // armour
      if (this._tink <= 0) { this._tink = 0.12; Sfx.play('tink', 0.7) }
      return false
    }
    this.hp = Math.max(0, this.hp - dmg)
    this.flash = 1
    this.rig?.push(kx * 0.5, ky * 0.5) // stick-man bosses reel
    if (this._hurtSound <= 0) { this._hurtSound = 0.09; Sfx.play('boss_hurt', 0.7) }
    return true
  }
}
