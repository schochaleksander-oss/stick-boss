// Runs one boss fight: level, players, weapon rain, win and lose, and draws it all.
import { Game } from './game.js'
import { World } from './world.js'
import { Fighter } from './fighter.js'
import { Fx } from './fx.js'
import { Sfx } from '../audio.js'
import { Weapons } from '../weapons.js'
import { Pickup } from './pickup.js'
import { clamp, dist, lerp, rnd } from './util.js'
import { sim } from './sim.js'

// Dark corners and a dark strip behind the bars, one small picture for all.
let shade = null
function paintShade() {
  const c = document.createElement('canvas'), x = c.getContext('2d')
  c.width = 320
  c.height = 180
  const v = x.createRadialGradient(160, 95, 80, 160, 95, 200)
  v.addColorStop(0, 'rgba(6,7,16,0)'); v.addColorStop(1, 'rgba(6,7,16,0.6)')
  x.fillStyle = v
  x.fillRect(0, 0, 320, 180)
  const t = x.createLinearGradient(0, 0, 0, 34)
  t.addColorStop(0, 'rgba(6,7,16,0.6)'); t.addColorStop(1, 'rgba(6,7,16,0)')
  x.fillStyle = t
  x.fillRect(0, 0, 320, 34)
  return c
}

const LEFT = -400, TOP = -200, WIDE = 2720, TALL = 1500 // the painted scenery

export class Arena {
  state = 'intro' // intro, fight, won, lost
  time = 0        // fight seconds
  cam = { x: 960, y: 540, zoom: 1 }
  _drop = 1.2
  _back = null

  constructor(info, mod, players) {
    this.info = info
    const w = this.world = Game.world = new World()
    Fx.reset()
    this.level = w.level = new mod.Level(w)
    this.level.build()
    const b = this.boss = w.boss = new mod.Boss()
    b.color = info.color
    b.maxHp *= 1 + 0.6 * (players.length - 1)
    b.hp = b.maxHp
    w.enemies.push(b)
    b.enter()
    w.fighters = players.map((p, i) => {
      const f = new Fighter(i, p.color, p.device), s = this.level.spawns[i % this.level.spawns.length]
      f.x = s.x
      f.y = s.y
      return f
    })
    this.fighters = w.fighters
  }
  begin() {
    Game.ui.fight(this)
    Game.ui.intro(this.info)
    Sfx.music(this.info.music)
    const self = this, boss = this.boss
    boss.run(function* () {
      yield* boss.intro()
      Game.ui.endIntro()
      self.state = 'fight'
      boss.begin()
    }())
  }

  step(dt) { sim(() => this._step(dt)) }
  /** Online: this friend left. */
  kick(f) { sim(() => f.die()) }
  _step(dt) {
    Game.dt = dt
    this.world.step(dt)
    for (const f of this.fighters) if (!f.dead && f.y > 1200) f.die(0, -900)
    if (this.state !== 'fight') return
    this.time += dt
    if ((this._drop -= dt) <= 0) {
      this._drop = 5 / (0.6 + 0.4 * this.fighters.length)
      if (this.world.pickups.length < 2 + this.fighters.length) Pickup.spawn(Weapons.randomId(), rnd(...this.level.dropX), -60, null, true)
    }
  }

  onDied(f) {
    if (this.state === 'won') return
    if (f.lives > 0) {
      this.world.later(1.4, () => { if (this.state !== 'lost') { const s = this._safeSpawn(); f.respawn(s.x, s.y) } })
    } else if (this.fighters.every(o => o.dead && o.lives <= 0)) {
      this.state = 'lost'
      Sfx.play('lose')
      this.world.later(1.2, () => Game.ui.result(false, this.time, false))
    }
  }
  /** The spawn point farthest from the boss, with ground below it. */
  _safeSpawn() {
    const p = this.boss.aimPoint(), ok = this.level.spawns.filter(s => this.world.groundY(s.x, s.y - 40, 500) !== null)
    return (ok.length ? ok : this.level.spawns).reduce((a, b) => dist(b, p) > dist(a, p) ? b : a)
  }
  crits = 0 // hits on heads and weak spots
  won() {
    if (this.state === 'lost') return
    this.state = 'won'
    for (const f of this.fighters) f.safe(999)
    const record = Game.beaten(this.time)
    Sfx.play('win')
    this.world.later(1, () => Game.ui.result(true, this.time, record))
  }

  /** Online everybody has an own screen: it follows the own player. */
  _seen() {
    const all = this.world.players(), me = all.filter(f => f.index === Game.me)
    return me.length ? me : all
  }
  /** Camera: goes nearer when all are close together, so small screens see more. Real seconds. */
  look(dt) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
    const b = this.boss
    for (const p of [...this._seen().map(f => f.center()), ...(b.hidden || b.gone ? [] : [b.aimPoint()])]) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y)
    }
    if (x0 > x1) { x0 = 0; x1 = 1920; y0 = 0; y1 = 1080 }
    const zoom = clamp(Math.min(1920 / (x1 - x0 + 760), 1080 / (y1 - y0 + 560)), 1, this.level.zoomMax)
    const hw = 960 / zoom, hh = 540 / zoom, k = 1 - Math.exp(-2.6 * dt), c = this.cam
    c.x = lerp(c.x, clamp((x0 + x1) / 2, hw - 40, 1960 - hw), k)
    c.y = lerp(c.y, clamp((y0 + y1) / 2 - 20, hh, 1080 - hh), k)
    c.zoom = lerp(c.zoom, zoom, k)
  }

  /** W, H: canvas size in real pixels. Returns the view {s, ox, oy}: screen = world * s + o. */
  view(W, H) {
    const s = Math.min(W / 1920, H / 1080) * this.cam.zoom, q = Fx.shakePower * s
    return { s, ox: W / 2 - this.cam.x * s + rnd(-q, q), oy: H / 2 - this.cam.y * s + rnd(-q, q) }
  }
  draw(ctx, W, H) {
    const w = this.world, l = this.level, v = this.view(W, H)
    // Scenery moves a little less than the front: depth.
    const bx = v.ox * 0.75 + (W / 2 - 960 * v.s) * 0.25, by = v.oy * 0.75 + (H / 2 - 540 * v.s) * 0.25
    ctx.setTransform(v.s, 0, 0, v.s, bx, by)
    if (!this._back || this._quality !== Game.quality) this._paint()
    ctx.drawImage(this._back, LEFT, TOP, WIDE, TALL)
    l.drawBack(ctx, l.time)
    ctx.setTransform(v.s, 0, 0, v.s, v.ox, v.oy)
    l.drawAmbient(ctx)
    const boss = this.boss
    if (!boss.hidden) boss.drawBack(ctx)
    for (const s of w.solids) s.draw(ctx)
    for (const c of w.crates) c.draw(ctx)
    this._shadows(ctx)
    Fx.drawWarnings(ctx)
    for (const r of w.ragdolls) r.draw(ctx)
    if (!boss.hidden) boss.draw(ctx)
    for (const e of w.enemies) if (e !== boss) e.draw(ctx)
    for (const p of w.pickups) p.draw(ctx)
    for (const f of w.fighters) f.draw(ctx)
    for (const s of w.shots) s.draw(ctx)
    Fx.draw(ctx)
    l.drawFront(ctx, l.time)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(shade ??= paintShade(), 0, 0, W, H)
    return v
  }
  /** Soft shadow on the ground below everybody, smaller with height. */
  _shadows(ctx) {
    const w = this.world, one = (o, r) => {
      const y = w.groundY(o.x, o.y - 12, 420)
      if (y === null) return
      const k = 1 - clamp((y - o.y) / 420, 0, 1)
      ctx.fillStyle = `rgba(0,0,0,${(0.42 * k).toFixed(3)})`
      ctx.beginPath(); ctx.ellipse(o.x, y + 2, r * (0.5 + 0.5 * k), Math.min(r * 0.16, 9), 0, 0, 7); ctx.fill()
    }
    for (const f of w.fighters) if (!f.dead) one(f, 30)
    for (const p of w.pickups) one(p, 24)
    for (const e of w.enemies) if (!e.hidden) one(e, e === this.boss ? 72 : 28)
  }
  _paint() {
    this._quality = Game.quality
    const q = [0.4, 0.6, 1][Game.quality], c = this._back = document.createElement('canvas')
    c.width = WIDE * q
    c.height = TALL * q
    const x = c.getContext('2d')
    x.setTransform(q, 0, 0, q, -LEFT * q, -TOP * q)
    const g = x.createLinearGradient(0, TOP, 0, 1150)
    g.addColorStop(0, this.level.skyTop)
    g.addColorStop(1, this.level.skyBottom)
    x.fillStyle = g
    x.fillRect(LEFT, TOP, WIDE, TALL)
    this.level.paintBack(x)
  }
}
