// One boss arena, 1920x1080, all on one screen. Override build(), paintBack(), drawBack(), step().
// Falling below y 1200 kills. Phones see more at the sides: paint scenery from x -400 to 2320, y -200 to 1300.
import { Game } from './game.js'
import { Fx } from './fx.js'
import { Sfx } from '../audio.js'
import { P, TAU, alpha, box, circle, lighter, line, mix, rnd, toward } from './util.js'
import { looksRandom } from './sim.js'

export class Level {
  skyTop = '#2b2d4a'
  skyBottom = '#e88f6a'
  solidColor = '#23243a'
  accent = '#ff8a5c'      // top edge of solids
  ambient = ''            // "", "dust", "snow", "embers", "petals"
  spawns = [P(300, 700), P(420, 700), P(540, 700), P(660, 700)] // feet
  dropX = [250, 1670]     // weapons fall between these
  time = 0
  zoomMax = 1.35          // how near the camera may go (1 = always all)
  _bits = []

  constructor(world) { this.world = world }
  // ---- override these ----
  /** Place solids, ledges, crates. */
  build() {}
  /** Scenery that never moves, painted once into a picture. Calm, low contrast: players must stand out. */
  paintBack(ctx) {}
  /** Scenery that moves, every frame. Keep it cheap. */
  drawBack(ctx, time) {}
  /** On top of everything (fog, front plants). */
  drawFront(ctx, time) {}
  /** Moving platforms (set solid.x, solid.y: riders go along) and hazards. */
  update(dt) {}

  // ---- tools; x, y = top left corner ----
  /** A block. o: any Solid field, e.g. {color, friction: 0.1 (ice)} */
  addSolid(x, y, w, h, o = {}) {
    const s = Object.assign(new Solid(), { x, y, px: x, py: y, w, h, color: this.solidColor, accent: this.accent }, o)
    this.world.solids.push(s)
    return s
  }
  /** A thin ledge: jump through from below, drop through with down + jump. */
  addLedge(x, y, w, h = 20, o = {}) { return this.addSolid(x, y, w, h, { oneway: true, ...o }) }
  /** A block that breaks after hp damage from anyone. */
  addBreakable(x, y, w, h, hp, color = '#a8713d', o = {}) { return this.addSolid(x, y, w, h, { hp, maxHp: hp, color, ...o }) }
  /** A box that can be pushed and shot. x = middle, y = floor. */
  addCrate(x, y, size = 56, hp = 40) {
    const c = new Crate(x, y, size, hp)
    this.world.crates.push(c)
    return c
  }

  step(dt) {
    this.time += dt
    this.update(dt)
    this._ambientStep(dt)
  }
  _ambientStep(dt) {
    if (!this.ambient) return
    if (!this._bits.length) {
      const n = Game.quality === 0 ? 30 : 80
      for (let i = 0; i < n; i++) this._bits.push({ x: looksRandom(-300, 2220), y: looksRandom(-100, 1150), v: looksRandom(0.4, 1), s: looksRandom(1.5, 4.5), p: looksRandom(TAU) })
    }
    const [vx, vy] = { snow: [40, 160], embers: [15, -130], petals: [-110, 70], dust: [12, 6] }[this.ambient]
    for (const b of this._bits) {
      b.x += (vx + Math.sin(this.time + b.p) * 30) * b.v * dt
      b.y += (vy + Math.cos(this.time * 1.3 + b.p) * 12) * b.v * dt
      if (b.x < -300) b.x += 2520; else if (b.x > 2220) b.x -= 2520
      if (b.y < -100) b.y += 1250; else if (b.y > 1150) b.y -= 1250
    }
  }
  drawAmbient(ctx) {
    const color = { snow: '#ffffff', embers: '#ffa040', petals: '#ffc2d6', dust: '#ffffff' }[this.ambient]
    if (!color) return
    ctx.fillStyle = color
    if (this.ambient === 'embers') ctx.globalCompositeOperation = 'lighter'
    for (const b of this._bits) {
      ctx.globalAlpha = (this.ambient === 'dust' ? 0.25 : 0.7) * b.v
      ctx.beginPath()
      if (this.ambient === 'petals') ctx.ellipse(b.x, b.y, b.s * 1.6, b.s * 0.8, b.p + this.time * b.v, 0, TAU)
      else ctx.arc(b.x, b.y, b.s, 0, TAU)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
}

export class Solid {
  oneway = false
  friction = 1     // 0.1 = ice
  hp = 0           // > 0 = breakable
  maxHp = 0
  flash = 0
  gone = false
  onBreak = null
  /** own look: (ctx, solid) */
  art = null
  step(dt) { if (this.flash) this.flash = toward(this.flash, 0, dt * 7) }
  takeHit(dmg) {
    if (this.hp <= 0 || dmg <= 0) return false
    this.hp -= dmg
    this.flash = 1
    if (this.hp <= 0) {
      this.gone = true
      for (let i = 0; i < 4; i++) Fx.chunks(this.x + rnd(this.w), this.y + rnd(this.h), this.color, 6, 380)
      Sfx.play('crumble')
      this.onBreak?.(this)
    }
    return true
  }
  draw(ctx) {
    if (this.art) return this.art(ctx, this)
    const { x, y, w, h } = this, r = Math.min(8, h / 2), c = mix(this.color, '#ffffff', this.flash * 0.6)
    const g = ctx.createLinearGradient(0, y, 0, y + Math.min(h, 240)), top = Math.min(6, h / 2), edge = this.maxHp ? lighter(c, 0.25) : this.accent
    g.addColorStop(0, lighter(c, 0.1))
    g.addColorStop(1, mix(c, '#05060c', 0.5))
    box(ctx, x, y, w, h, r, g, '#07080f', 2)
    box(ctx, x, y, w, top, 3, edge)
    ctx.fillStyle = alpha('#ffffff', 0.4)
    ctx.fillRect(x + 3, y, w - 6, 1.5)
    if (h > 30) { ctx.fillStyle = alpha(edge, 0.14); ctx.fillRect(x + 1, y + top, w - 2, 10) }
    if (this.maxHp && this.hp < this.maxHp * 0.7) {
      line(ctx, [x + w * 0.7, y, x + w * 0.4, y + h * 0.4, x + w * 0.3, y + h * 0.7, x + w * 0.55, y + h], '#00000080', 3)
      if (this.hp < this.maxHp * 0.35) line(ctx, [x + w * 0.1, y, x + w * 0.35, y + h / 2, x + w * 0.15, y + h], '#00000080', 3)
    }
  }
}

/** Pushable box. x, y = top left like a solid; `b` is its moving body (feet). */
export class Crate {
  gone = false; flash = 0; friction = 1; oneway = false; maxHp = 0
  constructor(x, y, size, hp) { this.b = { x, y, w: size, h: size, vx: 0, vy: 0 }; this.w = this.h = size; this.hp = hp; this._sync() }
  _sync() { this.x = this.b.x - this.w / 2; this.y = this.b.y - this.h }
  push(v) { this.b.vx += Math.sign(v) * 70 }
  step(dt) {
    const b = this.b
    b.vy += 2400 * dt
    Game.world.move(b, dt)
    if (b.floor) b.vx = toward(b.vx, 0, 1300 * dt)
    this._sync()
    this.flash = toward(this.flash, 0, dt * 7)
    if (b.y > 1400) this.gone = true
  }
  takeHit(dmg, kx, ky) {
    if (this.hp <= 0) return false
    this.hp -= dmg
    this.flash = 1
    this.b.vx += kx * 0.4
    this.b.vy += ky * 0.4
    if (this.hp <= 0) {
      this.gone = true
      Fx.chunks(this.b.x, this.b.y - this.h / 2, '#a8713d', 16)
      Sfx.play('crumble', 0.8, 1.3)
    }
    return true
  }
  draw(ctx) {
    const { x, y, w } = this, f = c => mix(c, '#ffffff', this.flash * 0.7)
    box(ctx, x, y, w, w, 3, f('#7a4e28'))
    box(ctx, x + 6, y + 6, w - 12, w - 12, 2, f('#a8713d'))
    line(ctx, [x + 9, y + 9, x + w - 9, y + w - 9], f('#7a4e28'), 7)
    box(ctx, x, y, w, w, 3, null, '#4a2d14', 4)
  }
}
