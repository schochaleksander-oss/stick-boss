// All weapons: numbers, what they do, how they look.
// kind "gun" fires `pellets` shots, "melee" hits in front, "special" runs its own branch in use().
// Keys: name kind ammo rate(s between uses) dmg color drop(chance weight)
//   optional: two(hands) speed spread(rad) pellets recoil(look) kick(push back) knock shake sfx muzzle(px) shot(Shot fields)
//   reach lunge lift(upward speed) flash(muzzle light radius) every(min s between sounds) vol pitch shock(wave dmg) thrust
import { Game } from './core/game.js'
import { Combat } from './core/combat.js'
import { Shot } from './core/shot.js'
import { Fx } from './core/fx.js'
import { Sfx } from './audio.js'
import { TAU, box, circle, clamp, darker, dist, glow, lighter, line, norm, poly, rnd, wrap } from './core/util.js'

const DARK = '#22242e', EDGE = '#0c0c14', WOOD = '#9a5f33', STEEL = '#c9d2e0'

// ---- how shots look, around 0, 0, pointing +x ----
const flameArt = (ctx, s) => {
  const t = clamp(s.age / s.life, 0, 1)
  glow(ctx, 0, 0, 22 + 44 * t, t < 0.45 ? '#ffb02e' : '#ff4a1f', 1 - t * 0.7)
  if (t < 0.6) circle(ctx, 0, 0, 7 * (1 - t), '#fff0b0')
}
const shardArt = ctx => {
  glow(ctx, 0, 0, 30, '#7fd6ff', 0.8)
  poly(ctx, [-16, 0, -4, -7, 15, 0, -4, 7], '#c8f0ff', EDGE, 2)
  poly(ctx, [-9, 0, -3, -4, 8, 0], '#ffffff')
}
const arrowArt = ctx => {
  line(ctx, [-24, 0, 10, 0], EDGE, 6)
  line(ctx, [-24, 0, 10, 0], '#d9a864', 3)
  poly(ctx, [8, -6, 21, 0, 8, 6], STEEL, EDGE, 2)
  poly(ctx, [-27, -7, -16, 0, -27, 7, -22, 0], '#e8483f', EDGE, 1.5)
}
const grenadeArt = (ctx, s) => {
  circle(ctx, 0, 0, 11, EDGE)
  circle(ctx, 0, 0, 8.5, '#5d8a3c')
  box(ctx, -3, -14, 6, 6, 1, STEEL, EDGE, 1.5)
  if (s.age % 0.2 < 0.1) { glow(ctx, 0, 0, 30, '#ff4030'); circle(ctx, 0, 0, 3.5, '#ff5040') }
}
const sawArt = (ctx, s) => {
  ctx.rotate(s.age * 28)
  const pts = []
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU, r = i % 2 ? 13 : 21
    pts.push(Math.cos(a) * r, Math.sin(a) * r)
  }
  poly(ctx, pts, '#dfe6f0', EDGE, 2.5)
  circle(ctx, 0, 0, 7, '#e8483f')
  circle(ctx, 0, 0, 3, EDGE)
}
const boomerang = ctx => {
  poly(ctx, [-4, -24, 6, -22, 13, 0, 6, 22, -4, 24, 1, 0], '#ffb23e', EDGE, 2.5)
  line(ctx, [1, -19, 7, -12], '#e8483f', 5)
  line(ctx, [1, 19, 7, 12], '#e8483f', 5)
}
const spinArt = (ctx, s) => {
  glow(ctx, 0, 0, 36, '#ffb23e', 0.5)
  ctx.rotate(s.age * 22)
  boomerang(ctx)
}

// ---- special weapons ----
const targets = team => team === 'player'
  ? Game.world.enemies.filter(e => !e.gone && !e.dead).map(e => ({ t: e, p: e.aimPoint() }))
  : Game.world.players().map(f => ({ t: f, p: f.center() }))

function bolt(a, b, color) {
  const n = Math.max(2, Math.round(dist(a, b) / 45))
  let x = a.x, y = a.y
  for (let i = 1; i <= n; i++) {
    const j = i < n ? 18 : 0, nx = a.x + (b.x - a.x) * i / n + rnd(-j, j), ny = a.y + (b.y - a.y) * i / n + rnd(-j, j)
    Fx.line(x, y, nx, ny, color, 5, 0.16)
    x = nx
    y = ny
  }
}

// First whatever stands in the way, then jumps on to the nearest ones.
function lightning(w, tip, aim, team, mult) {
  const end = Game.world.rayEnd(tip.x, tip.y, tip.x + aim.x * 560, tip.y + aim.y * 560)
  const first = Combat.find(tip.x, tip.y, end.x, end.y, 45, team).sort((a, b) => dist(a, tip) - dist(b, tip))[0]
  if (!first) return bolt(tip, end, w.color)
  const done = new Set()
  let from = tip, next = { t: first.target, p: { x: first.x, y: first.y }, hit: first }, dmg = w.dmg * mult
  for (let i = 0; next && i < 4; i++) {
    const { t, p, hit } = next, d = norm(p.x - from.x, p.y - from.y)
    bolt(from, p, w.color)
    Fx.flash(p.x, p.y, 26, w.color)
    Combat.hurt(hit || { target: t, mult: 1, part: 'body', hx: p.x, hy: p.y }, dmg, d.x * w.knock, d.y * w.knock, from.x, from.y)
    done.add(t)
    from = p
    dmg = w.dmg * mult * 0.75
    next = targets(team).filter(o => !done.has(o.t) && dist(o.p, from) < 360).sort((a, b) => dist(a.p, from) - dist(b.p, from))[0]
  }
}

function laser(w, tip, aim, team, mult) {
  const end = Game.world.rayEnd(tip.x, tip.y, tip.x + aim.x * 2400, tip.y + aim.y * 2400)
  Combat.hitLine(tip.x, tip.y, end.x, end.y, 12, w.dmg * mult, w.knock, team)
  Fx.line(tip.x, tip.y, end.x, end.y, w.color, 10, 0.18)
  Fx.line(tip.x, tip.y, end.x, end.y, '#ffffff', 3, 0.12)
  Fx.flash(end.x, end.y, 24, w.color)
  Fx.burst(end.x, end.y, w.color, 6, { speed: 300 })
}

// Flies out, slows, comes back and can hit a second time.
function throwBoomerang(w, tip, aim, team, mult) {
  const s = Shot.spawn(tip.x, tip.y, aim.x * w.speed, aim.y * w.speed, { team, dmg: w.dmg * mult, knock: w.knock, ...w.shot })
  let back = false
  s.step = function (dt) {
    if (this.team === team) { // parried: flies straight
      this.vx -= aim.x * 2200 * dt
      this.vy -= aim.y * 2200 * dt
      if (!back && this.vx * aim.x + this.vy * aim.y < 0) { back = true; this._done.clear() }
    }
    Shot.prototype.step.call(this, dt)
  }
}

function melee(id, w, x, y, aim, team, user, mult) {
  const p = { x: x + aim.x * w.reach * 0.7, y: y + aim.y * w.reach * 0.7 }
  const saber = id === 'lightsaber'
  if (saber || id === 'sword') for (const s of Game.world.shots) if (s.team !== team && (saber || s.reflect) && dist(s, p) < w.reach * (saber ? 1.7 : 1)) {
    s.turnBack(aim)
    s.team = team
    if (saber) s.homing = 5
    Fx.flash(s.x, s.y, 26, saber ? w.color : undefined)
    Sfx.play('parry')
  }
  let hit
  if (w.thrust) { // a stab along a thin line; the arm pokes, it does not swing
    if (user) { user.rig._swing = 0; user.rig._punch[0] = 0.13; user.rig._dir = { x: aim.x, y: aim.y } }
    const bx = x + aim.x * w.reach, by = y + aim.y * w.reach
    hit = Combat.hitLine(x, y, bx, by, 24, w.dmg * mult, w.knock, team, { x, y })
    Fx.line(x + aim.x * 40, y + aim.y * 40, bx, by, '#ffffff', 5, 0.1)
  } else hit = Combat.hitCircle(p.x, p.y, w.reach * 0.75, w.dmg * mult, w.knock, team, { x, y })
  if (w.shock) {
    Combat.hitCircle(p.x, p.y, 150, w.shock * mult, 600, team, p, true)
    Fx.ring(p.x, p.y, 150, '#ffe2a0', 0.3)
    Fx.burst(p.x, p.y, '#ffd070', 14, { speed: 600 })
    Fx.smoke(p.x, p.y, '#b8b0a0', 5, 30, 220)
    Fx.shake(14)
    Sfx.play('slam', 0.8)
  }
  if (hit) {
    Fx.hitstop(w.shock ? 0.09 : 0.05)
    Fx.flash(p.x, p.y, 30, saber ? w.color : undefined)
    Sfx.play('slash')
  }
}

export const Weapons = {
  DATA: {
    pistol: { name: 'PISTOL', kind: 'gun', ammo: 18, rate: 0.2, dmg: 13, color: '#c9d2e0', drop: 10, speed: 2200, spread: 0.02, recoil: 0.5, kick: 50, sfx: 'shoot_pistol', muzzle: 34 },
    shotgun: { name: 'SHOTGUN', kind: 'gun', ammo: 6, rate: 0.6, dmg: 9, color: '#d98a4b', drop: 8, two: true, speed: 1900, spread: 0.2, pellets: 7, recoil: 1.2, kick: 420, shake: 9, sfx: 'shoot_shotgun', muzzle: 52, shot: { life: 0.35 } },
    sword: { name: 'SWORD', kind: 'melee', ammo: 16, rate: 0.26, dmg: 24, color: '#e6edf7', drop: 8, reach: 62, knock: 600, lunge: 260, sfx: 'swing' },
    smg: { name: 'SMG', kind: 'gun', ammo: 36, rate: 0.07, dmg: 7, color: '#ffe14d', drop: 8, speed: 2000, spread: 0.11, recoil: 0.25, kick: 35, knock: 90, sfx: 'shoot_smg', muzzle: 38, shot: { r: 4 } },
    rifle: { name: 'RIFLE', kind: 'gun', ammo: 21, rate: 0.14, dmg: 14, color: '#8fd65a', drop: 7, two: true, speed: 2800, spread: 0.012, recoil: 0.45, kick: 60, sfx: 'shoot_rifle', muzzle: 58 },
    sniper: { name: 'SNIPER', kind: 'gun', ammo: 4, rate: 0.9, dmg: 75, color: '#5ce1c6', drop: 4, two: true, speed: 4200, recoil: 1.5, kick: 600, knock: 800, shake: 14, sfx: 'shoot_sniper', muzzle: 68, flash: 40, shot: { pierce: 9, r: 7 } },
    rocket: { name: 'ROCKETS', kind: 'gun', ammo: 3, rate: 0.8, dmg: 85, color: '#ff6a3a', drop: 3, two: true, speed: 900, recoil: 1.4, kick: 380, shake: 8, sfx: 'shoot_rocket', muzzle: 46, flash: 36, shot: { style: 'rocket', r: 9, explode: 150, trail: true } },
    grenade: { name: 'GRENADES', kind: 'gun', ammo: 5, rate: 0.55, dmg: 60, color: '#7cbb4a', drop: 5, two: true, speed: 1100, lift: 220, recoil: 1, kick: 200, sfx: 'shoot_grenade', muzzle: 44, shot: { art: grenadeArt, turn: false, r: 10, gravity: 1800, bounces: 999, explode: 145, life: 1.3 } },
    laser: { name: 'LASER', kind: 'special', ammo: 12, rate: 0.25, dmg: 23, color: '#ff3f8e', drop: 4, two: true, knock: 150, recoil: 0.3, kick: 30, sfx: 'shoot_laser', muzzle: 48 },
    flamethrower: { name: 'FLAMER', kind: 'gun', ammo: 90, rate: 0.05, dmg: 3, color: '#ff9a2e', drop: 5, two: true, speed: 850, spread: 0.17, recoil: 0.08, kick: 8, knock: 30, sfx: 'shoot_flame', every: 0.15, vol: 0.6, muzzle: 48, flash: 14, shot: { art: flameArt, color: '#ff8a2a', r: 16, life: 0.34, pierce: 99, reflect: false, onHit: t => t.burn?.(1.5) } },
    ice: { name: 'ICE GUN', kind: 'gun', ammo: 16, rate: 0.22, dmg: 15, color: '#7fd6ff', drop: 6, two: true, speed: 1300, spread: 0.03, recoil: 0.5, kick: 50, knock: 120, sfx: 'shoot_ice', muzzle: 44, shot: { art: shardArt, color: '#bfeaff', r: 9, onHit: (t, s) => { t.slow?.(2); Fx.ring(s.x, s.y, 46, '#bfeaff', 0.3) } } },
    bow: { name: 'BOW', kind: 'gun', ammo: 9, rate: 0.45, dmg: 32, color: '#d9a864', drop: 7, two: true, speed: 1700, lift: 60, recoil: 0.6, kick: 30, knock: 420, sfx: 'shoot_bow', muzzle: 30, flash: 0, shot: { art: arrowArt, gravity: 800, r: 6, pierce: 1 } },
    saw: { name: 'SAWS', kind: 'gun', ammo: 8, rate: 0.42, dmg: 32, color: '#ff5470', drop: 5, two: true, speed: 1100, recoil: 0.7, kick: 120, knock: 350, sfx: 'shoot_saw', muzzle: 48, shot: { art: sawArt, turn: false, r: 19, bounces: 5, pierce: 6, life: 2.4 } },
    lightning: { name: 'ZAPPER', kind: 'special', ammo: 14, rate: 0.3, dmg: 18, color: '#8ab4ff', drop: 4, two: true, knock: 200, recoil: 0.4, kick: 40, sfx: 'zap', muzzle: 46 },
    hammer: { name: 'HAMMER', kind: 'melee', ammo: 6, rate: 0.85, dmg: 40, color: '#ffc24a', drop: 5, two: true, reach: 84, knock: 1300, lunge: 130, shock: 16, sfx: 'whoosh' },
    spear: { name: 'SPEAR', kind: 'melee', ammo: 14, rate: 0.36, dmg: 22, color: '#e8483f', drop: 7, two: true, reach: 140, knock: 500, lunge: 210, thrust: true, sfx: 'swing', pitch: 1.3 },
    lightsaber: { name: 'LIGHT SABER', kind: 'melee', ammo: 18, rate: 0.2, dmg: 18, color: '#4dff9a', drop: 4, reach: 76, knock: 350, lunge: 200, sfx: 'zap', vol: 0.6, pitch: 0.55 },
    boomerang: { name: 'BOOMERANG', kind: 'special', ammo: 11, rate: 0.5, dmg: 20, color: '#ffb23e', drop: 6, speed: 1400, knock: 380, recoil: 0.3, kick: 0, sfx: 'throw', muzzle: 30, shot: { art: spinArt, turn: false, r: 22, pierce: 99, walls: false, life: 1.4 } },
  },

  randomId() {
    let r = rnd(Object.values(this.DATA).reduce((n, w) => n + w.drop, 0))
    for (const id in this.DATA) if ((r -= this.DATA[id].drop) < 0) return id
    return 'pistol'
  },

  /** Fire once from x, y along aim {x, y}. user may be null; bosses use this too, with team "enemy". */
  use(id, x, y, aim, team, user = null, mult = 1) {
    const w = this.DATA[id], now = Game.world.time
    if (!w.every || !(Math.abs(now - w._heard) < w.every)) {
      w._heard = now
      Sfx.play(w.sfx, w.vol ?? 1, w.pitch ?? 1)
    }
    if (w.shake) Fx.shake(w.shake)
    if (w.kind === 'melee') return melee(id, w, x, y, aim, team, user, mult)
    const m = w.muzzle ?? 30, tip = Game.world.rayEnd(x, y, x + aim.x * m, y + aim.y * m)
    if (id === 'laser') return laser(w, tip, aim, team, mult)
    if (id === 'lightning') return lightning(w, tip, aim, team, mult)
    if (id === 'boomerang') return throwBoomerang(w, tip, aim, team, mult)
    if (w.flash !== 0) Fx.flash(tip.x, tip.y, w.flash ?? 20, id === 'ice' ? w.color : undefined)
    const a = Math.atan2(aim.y, aim.x), n = w.pellets ?? 1
    for (let i = 0; i < n; i++) {
      const b = a + rnd(-1, 1) * (w.spread ?? 0), v = w.speed * (n > 1 ? rnd(0.85, 1.1) : 1)
      Shot.spawn(tip.x, tip.y, Math.cos(b) * v, Math.sin(b) * v - (w.lift ?? 0), { team, dmg: w.dmg * mult, knock: w.knock ?? 200, ...w.shot })
    }
  },

  /** Draws weapon `id` gripped at x, y, pointing along `angle`. */
  draw(ctx, id, x, y, angle, k = 1) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(k, Math.cos(angle) < 0 ? -k : k)
    const c = this.DATA[id].color
    const b = (x, y, w, h, fill, r = 2) => box(ctx, x, y, w, h, r, fill, EDGE, 2.5)
    const p = (pts, fill) => poly(ctx, pts, fill, EDGE, 2.5)
    const dot = (x, y, r, fill) => { circle(ctx, x, y, r + 1.5, EDGE); circle(ctx, x, y, r, fill) }
    const rod = (pts, fill, width) => { line(ctx, pts, EDGE, width + 4); line(ctx, pts, fill, width) }
    switch (id) {
      case 'pistol':
        p([-5, -3, 5, -3, 2, 12, -8, 11], DARK)
        b(-6, -10, 32, 9, c)
        b(2, -7, 16, 3, DARK, 1)
        break
      case 'shotgun':
        p([-20, -2, 0, -7, 2, 2, -20, 8], WOOD)
        b(0, -9, 46, 5, STEEL)
        b(0, -4, 42, 4, DARK)
        b(14, -5, 18, 9, c, 3)
        break
      case 'sword':
        p([8, -5, 60, -4, 72, 0, 60, 5, 8, 5], c)
        line(ctx, [12, 1, 60, 1], darker(c, 0.3), 2)
        b(4, -11, 6, 22, '#f2bf4d')
        b(-10, -3, 14, 7, WOOD)
        break
      case 'smg':
        b(5, 0, 7, 17, DARK)
        p([-6, -3, 3, -3, 0, 11, -9, 10], DARK)
        b(-13, -10, 38, 11, c, 3)
        b(25, -8, 11, 5, STEEL)
        line(ctx, [-6, -5, 16, -5], darker(c, 0.5), 3)
        break
      case 'rifle':
        p([-24, -6, -6, -8, -6, 2, -16, 2, -24, 8], DARK)
        p([10, 0, 19, 0, 24, 15, 15, 16], DARK)
        b(-7, -9, 34, 10, c)
        b(27, -8, 14, 7, darker(c, 0.4))
        b(40, -6, 18, 4, DARK, 1)
        b(0, -15, 14, 4, DARK)
        break
      case 'sniper':
        p([-24, -5, -4, -7, -2, 2, -12, 2, -24, 9], c)
        b(-4, -7, 30, 8, c)
        b(24, -6, 42, 4, DARK, 1)
        b(62, -8, 8, 8, DARK)
        b(-2, -17, 26, 7, DARK, 3)
        dot(23, -13.5, 3, '#aef4ff')
        break
      case 'rocket':
        p([-4, 0, 6, 0, 4, 13, -5, 13], DARK)
        b(-22, -14, 56, 15, '#5b6b4a', 3)
        p([-22, -14, -28, -17, -28, 4, -22, 1], DARK)
        p([34, -13, 40, -13, 49, -6.5, 40, 0, 34, 0], c)
        b(8, -14, 7, 15, '#f2bf4d', 1)
        break
      case 'grenade':
        p([-22, -5, -6, -7, -6, 3, -22, 9], WOOD)
        b(22, -11, 24, 11, DARK, 3)
        b(-8, -10, 18, 13, c, 3)
        dot(15, -1, 11, c)
        dot(15, -1, 4, DARK)
        break
      case 'laser':
        p([-6, -2, 4, -2, 1, 12, -9, 11], DARK)
        p([-14, -12, 22, -12, 34, -7, 34, -2, 20, 2, -14, 0], '#e9ecf5')
        b(34, -7, 14, 5, DARK)
        for (const x of [2, 11, 20]) b(x, -14, 5, 13, c)
        dot(49, -4.5, 4, lighter(c, 0.4))
        glow(ctx, 49, -4.5, 17, c)
        break
      case 'flamethrower':
        dot(-12, 4, 10, '#e8483f')
        p([-4, -2, 6, -2, 3, 11, -7, 10], DARK)
        b(-10, -10, 34, 9, '#6b7080', 3)
        b(24, -9, 20, 6, DARK)
        p([42, -12, 52, -14, 52, 2, 42, 0], c)
        glow(ctx, 55, -6, 15, c)
        break
      case 'ice':
        p([-6, -2, 4, -2, 1, 12, -9, 11], DARK)
        b(-14, -11, 36, 12, '#eaf8ff', 5)
        dot(2, -12, 8, c)
        p([22, -11, 34, -9, 46, -14, 40, -5, 46, 4, 34, -1, 22, 1], c)
        glow(ctx, 40, -5, 18, c, 0.8)
        break
      case 'bow':
        line(ctx, [-4, -30, -14, 0, -4, 30], '#eef1f8', 1.5)
        rod([-4, -30, 12, -20, 17, -8, 9, 0, 17, 8, 12, 20, -4, 30], c, 5)
        line(ctx, [9, -4, 9, 4], '#e8483f', 8)
        line(ctx, [-14, 0, 28, 0], '#f2e3c4', 2.5)
        p([26, -5, 37, 0, 26, 5], STEEL)
        break
      case 'saw':
        p([-6, -2, 4, -2, 1, 12, -9, 11], DARK)
        b(-18, -10, 36, 12, '#f2bf4d', 3)
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * TAU
          p([32 + Math.cos(a - 0.3) * 12, -5 + Math.sin(a - 0.3) * 12, 32 + Math.cos(a + 0.2) * 19, -5 + Math.sin(a + 0.2) * 19, 32 + Math.cos(a + 0.4) * 12, -5 + Math.sin(a + 0.4) * 12], STEEL)
        }
        dot(32, -5, 13, STEEL)
        dot(32, -5, 4, c)
        break
      case 'lightning':
        p([-6, -2, 4, -2, 1, 12, -9, 11], DARK)
        b(-14, -10, 30, 11, '#4a3f7a', 4)
        b(16, -7, 24, 5, '#d98a4b', 1)
        for (const x of [20, 28]) b(x, -12, 4, 15, c, 2)
        rod([38, -5, 46, -15, 54, -12], STEEL, 3)
        rod([38, -4, 46, 7, 54, 4], STEEL, 3)
        line(ctx, [53, -11, 49, -5, 56, -3, 53, 3], '#ffffff', 2.5)
        glow(ctx, 53, -4, 20, c)
        break
      case 'hammer':
        b(-14, -3.5, 58, 7, WOOD)
        b(-12, -4.5, 16, 9, DARK)
        b(40, -22, 28, 44, '#8d96aa', 5)
        b(40, -22, 28, 9, c, 3)
        b(40, 13, 28, 9, c, 3)
        break
      case 'spear':
        rod([-26, 0, 52, 0], WOOD, 4.5)
        p([34, -2, 30, -12, 42, -6, 46, -2], c)
        p([34, 2, 30, 12, 42, 6, 46, 2], c)
        p([50, -8, 74, 0, 50, 8, 45, 0], STEEL)
        break
      case 'lightsaber':
        for (const x of [20, 36, 52, 66]) glow(ctx, x, 0, 19, c, 0.75)
        line(ctx, [9, 0, 68, 0], c, 9)
        line(ctx, [9, 0, 68, 0], '#ffffff', 4)
        b(-12, -4.5, 19, 9, STEEL)
        b(5, -6, 5, 12, DARK, 1)
        b(-6, -4.5, 4, 9, DARK, 1)
        break
      case 'boomerang':
        ctx.translate(8, -4)
        ctx.rotate(-0.25)
        boomerang(ctx)
        break
    }
    ctx.restore()
  },
}
