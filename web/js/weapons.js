// All weapons: numbers, what they do, how they look.
// kind "gun" fires `pellets` shots, "melee" hits in front, "special" runs its own branch in use().
// Keys: name kind ammo rate(s between uses) dmg color drop(chance weight)
//   optional: two(hands) speed spread(rad) pellets recoil(look) kick(push back) knock shake sfx muzzle(px) shot(Shot fields)
//   beam(width: a ray through everything) burst(s between the pellets) bits(small bombs at the end) pull(sucks targets in)
//   deflect(1 = shots, 2 = also rays, from afar) grind(no stop on a hit, for fast blades)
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

const quarrelArt = ctx => {
  line(ctx, [-18, 0, 12, 0], EDGE, 7)
  line(ctx, [-18, 0, 12, 0], '#8d96aa', 4)
  poly(ctx, [10, -6, 24, 0, 10, 6], STEEL, EDGE, 2)
}
const hatchet = ctx => {
  line(ctx, [-16, 0, 16, 0], EDGE, 8)
  line(ctx, [-16, 0, 16, 0], WOOD, 4)
  poly(ctx, [6, -2, 4, -17, 20, -13, 18, -2], STEEL, EDGE, 2.5)
}
const star = ctx => {
  const pts = []
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, r = i % 2 ? 4.5 : 13; pts.push(Math.cos(a) * r, Math.sin(a) * r) }
  poly(ctx, pts, '#aab4c6', EDGE, 2)
  circle(ctx, 0, 0, 2.2, EDGE)
}
const spinning = (art, speed) => (ctx, s) => { ctx.rotate(s.age * speed * (s.vx < 0 ? -1 : 1)); art(ctx) }
const plasmaArt = (ctx, s) => {
  const r = 11 + Math.sin(s.age * 50) * 1.5
  glow(ctx, 0, 0, 44, '#5a7dff', 0.9)
  circle(ctx, 0, 0, r, '#7d9bff')
  circle(ctx, 0, 0, r * 0.6, '#ffffff')
}
const gasArt = (ctx, s) => {
  const t = clamp(s.age / s.life, 0, 1)
  glow(ctx, 0, 0, 24 + 40 * t, '#8fd62a', 0.75 * (1 - t))
  for (let i = 0; i < 3; i++) circle(ctx, Math.cos(i * 2.1 + s.age * 4) * 12 * t, Math.sin(i * 2.1 + s.age * 4) * 12 * t, 5 * (1 - t), '#c8f06a')
}
const waveArt = (ctx, s) => {
  ctx.lineCap = 'round'
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = '#8ff0ff'
    ctx.globalAlpha = 0.9 - i * 0.28
    ctx.lineWidth = 6 - i * 1.5
    ctx.beginPath(); ctx.arc(-34 - i * 13, 0, 40, -0.95, 0.95); ctx.stroke()
  }
}
const holeArt = (ctx, s) => {
  glow(ctx, 0, 0, 90, '#8a4dff', 0.8)
  for (let i = 0; i < 3; i++) {
    const a = s.age * 9 + i * TAU / 3
    line(ctx, [Math.cos(a) * 40, Math.sin(a) * 40, Math.cos(a + 0.7) * 28, Math.sin(a + 0.7) * 28, Math.cos(a + 1.5) * 18, Math.sin(a + 1.5) * 18], '#c49bff', 4)
  }
  circle(ctx, 0, 0, 18, '#c49bff')
  circle(ctx, 0, 0, 15, '#08040f')
}
const sparkArt = ctx => { glow(ctx, 0, 0, 34, '#ffcf5a'); circle(ctx, 0, 0, 5, '#fff3c8') }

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
  Combat.hitLine(tip.x, tip.y, end.x, end.y, w.beam, w.dmg * mult, w.knock, team)
  Fx.line(tip.x, tip.y, end.x, end.y, w.color, w.beam * 0.85, 0.18)
  Fx.line(tip.x, tip.y, end.x, end.y, '#ffffff', w.beam * 0.25, 0.12)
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
  const saber = w.deflect === 2
  if (w.deflect) for (const s of Game.world.shots) if (s.team !== team && (saber || s.reflect) && dist(s, p) < w.reach * (saber ? 1.7 : 1)) {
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
    if (!w.grind) Fx.line(x + aim.x * 40, y + aim.y * 40, bx, by, '#ffffff', 5, 0.1)
  } else hit = Combat.hitCircle(p.x, p.y, w.reach * 0.75, w.dmg * mult, w.knock, team, { x, y })
  if (w.shock) {
    Combat.hitCircle(p.x, p.y, 150, w.shock * mult, 600, team, p, true)
    Fx.ring(p.x, p.y, 150, '#ffe2a0', 0.3)
    Fx.burst(p.x, p.y, '#ffd070', 14, { speed: 600 })
    Fx.smoke(p.x, p.y, '#b8b0a0', 5, 30, 220)
    Fx.shake(14)
    Sfx.play('slam', 0.8)
  }
  if (hit && w.grind) Fx.burst(p.x, p.y, '#ffd070', 3, { speed: 500, size: 5, life: 0.25 })
  else if (hit) {
    Fx.hitstop(w.shock ? 0.09 : 0.05)
    Fx.flash(p.x, p.y, 30, saber ? w.color : undefined)
    Sfx.play('slash')
  }
}

// Small bombs that fly out where a big one went off.
function scatter(w, s, mult) {
  const { n, dmg, r } = w.bits
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * (i + 0.5) / n
    Shot.spawn(s.x, s.y - 12, Math.cos(a) * 520, Math.sin(a) * 620, { team: s.team, dmg: dmg * mult, r: 6, art: sparkArt, gravity: 1800, bounces: 2, life: 0.7 + i * 0.05, explode: r })
  }
}

// A slow black hole: drags small enemies (or players) along, then bursts.
function vortex(s) {
  s.step = function (dt) {
    for (const { t, p } of targets(this.team)) {
      const d = dist(p, this)
      if (t === Game.world.boss || d > 380 || d < 20) continue
      t.vx += (this.x - p.x) / d * 3600 * dt
      t.vy += (this.y - p.y) / d * 3600 * dt
    }
    Shot.prototype.step.call(this, dt)
  }
}

export const Weapons = {
  DATA: {
    pistol: { name: 'PISTOL', kind: 'gun', ammo: 18, rate: 0.2, dmg: 13, color: '#c9d2e0', drop: 10, speed: 2200, spread: 0.02, recoil: 0.5, kick: 50, sfx: 'shoot_pistol', muzzle: 34 },
    shotgun: { name: 'SHOTGUN', kind: 'gun', ammo: 6, rate: 0.6, dmg: 9, color: '#d98a4b', drop: 8, two: true, speed: 1900, spread: 0.2, pellets: 7, recoil: 1.2, kick: 420, shake: 9, sfx: 'shoot_shotgun', muzzle: 52, shot: { life: 0.35 } },
    sword: { name: 'SWORD', kind: 'melee', ammo: 16, rate: 0.26, dmg: 24, color: '#e6edf7', drop: 8, reach: 62, knock: 600, lunge: 260, deflect: 1, sfx: 'swing' },
    smg: { name: 'SMG', kind: 'gun', ammo: 36, rate: 0.07, dmg: 7, color: '#ffe14d', drop: 8, speed: 2000, spread: 0.11, recoil: 0.25, kick: 35, knock: 90, sfx: 'shoot_smg', muzzle: 38, shot: { r: 4 } },
    rifle: { name: 'RIFLE', kind: 'gun', ammo: 21, rate: 0.14, dmg: 14, color: '#8fd65a', drop: 7, two: true, speed: 2800, spread: 0.012, recoil: 0.45, kick: 60, sfx: 'shoot_rifle', muzzle: 58 },
    sniper: { name: 'SNIPER', kind: 'gun', ammo: 4, rate: 0.9, dmg: 75, color: '#5ce1c6', drop: 4, two: true, speed: 4200, recoil: 1.5, kick: 600, knock: 800, shake: 14, sfx: 'shoot_sniper', muzzle: 68, flash: 40, shot: { pierce: 9, r: 7 } },
    rocket: { name: 'ROCKETS', kind: 'gun', ammo: 3, rate: 0.8, dmg: 85, color: '#ff6a3a', drop: 3, two: true, speed: 900, recoil: 1.4, kick: 380, shake: 8, sfx: 'shoot_rocket', muzzle: 46, flash: 36, shot: { style: 'rocket', r: 9, explode: 150, trail: true } },
    grenade: { name: 'GRENADES', kind: 'gun', ammo: 5, rate: 0.55, dmg: 60, color: '#7cbb4a', drop: 5, two: true, speed: 1100, lift: 220, recoil: 1, kick: 200, sfx: 'shoot_grenade', muzzle: 44, shot: { art: grenadeArt, turn: false, r: 10, gravity: 1800, bounces: 999, explode: 145, life: 1.3 } },
    laser: { name: 'LASER', kind: 'special', ammo: 12, rate: 0.25, dmg: 23, color: '#ff3f8e', drop: 4, two: true, beam: 12, knock: 150, recoil: 0.3, kick: 30, sfx: 'shoot_laser', muzzle: 48 },
    flamethrower: { name: 'FLAMER', kind: 'gun', ammo: 90, rate: 0.05, dmg: 3, color: '#ff9a2e', drop: 5, two: true, speed: 850, spread: 0.17, recoil: 0.08, kick: 8, knock: 30, sfx: 'shoot_flame', every: 0.15, vol: 0.6, muzzle: 48, flash: 14, shot: { art: flameArt, color: '#ff8a2a', r: 16, life: 0.34, pierce: 99, reflect: false, onHit: t => t.burn?.(1.5) } },
    ice: { name: 'ICE GUN', kind: 'gun', ammo: 16, rate: 0.22, dmg: 15, color: '#7fd6ff', drop: 6, two: true, speed: 1300, spread: 0.03, recoil: 0.5, kick: 50, knock: 120, sfx: 'shoot_ice', muzzle: 44, shot: { art: shardArt, color: '#bfeaff', r: 9, onHit: (t, s) => { t.slow?.(2); Fx.ring(s.x, s.y, 46, '#bfeaff', 0.3) } } },
    bow: { name: 'BOW', kind: 'gun', ammo: 9, rate: 0.45, dmg: 32, color: '#d9a864', drop: 7, two: true, speed: 1700, lift: 60, recoil: 0.6, kick: 30, knock: 420, sfx: 'shoot_bow', muzzle: 30, flash: 0, shot: { art: arrowArt, gravity: 800, r: 6, pierce: 1 } },
    saw: { name: 'SAWS', kind: 'gun', ammo: 8, rate: 0.42, dmg: 32, color: '#ff5470', drop: 5, two: true, speed: 1100, recoil: 0.7, kick: 120, knock: 350, sfx: 'shoot_saw', muzzle: 48, shot: { art: sawArt, turn: false, r: 19, bounces: 5, pierce: 6, life: 2.4 } },
    lightning: { name: 'ZAPPER', kind: 'special', ammo: 14, rate: 0.3, dmg: 18, color: '#8ab4ff', drop: 4, two: true, knock: 200, recoil: 0.4, kick: 40, sfx: 'zap', muzzle: 46 },
    hammer: { name: 'HAMMER', kind: 'melee', ammo: 6, rate: 0.85, dmg: 40, color: '#ffc24a', drop: 5, two: true, reach: 84, knock: 1300, lunge: 130, shock: 16, sfx: 'whoosh' },
    spear: { name: 'SPEAR', kind: 'melee', ammo: 14, rate: 0.36, dmg: 22, color: '#e8483f', drop: 7, two: true, reach: 140, knock: 500, lunge: 210, thrust: true, sfx: 'swing', pitch: 1.3 },
    lightsaber: { name: 'LIGHT SABER', kind: 'melee', ammo: 18, rate: 0.2, dmg: 18, color: '#4dff9a', drop: 4, reach: 76, knock: 350, lunge: 200, deflect: 2, sfx: 'zap', vol: 0.6, pitch: 0.55 },
    boomerang: { name: 'BOOMERANG', kind: 'special', ammo: 11, rate: 0.5, dmg: 20, color: '#ffb23e', drop: 6, speed: 1400, knock: 380, recoil: 0.3, kick: 0, sfx: 'throw', muzzle: 30, shot: { art: spinArt, turn: false, r: 22, pierce: 99, walls: false, life: 1.4 } },
    revolver: { name: 'REVOLVER', kind: 'gun', ammo: 6, rate: 0.42, dmg: 42, color: '#d8c08a', drop: 7, speed: 2800, recoil: 1.1, kick: 160, knock: 480, shake: 5, sfx: 'shoot_pistol', pitch: 0.65, muzzle: 40, flash: 30, shot: { r: 6 } },
    akimbo: { name: 'TWIN PISTOLS', kind: 'gun', ammo: 32, rate: 0.1, dmg: 10, color: '#9fb4d6', drop: 6, two: true, speed: 2200, spread: 0.06, recoil: 0.35, kick: 35, knock: 120, sfx: 'shoot_pistol', pitch: 1.2, vol: 0.8, muzzle: 36 },
    minigun: { name: 'MINIGUN', kind: 'gun', ammo: 90, rate: 0.045, dmg: 4, color: '#7d8798', drop: 4, two: true, speed: 2400, spread: 0.09, recoil: 0.16, kick: 34, knock: 60, sfx: 'shoot_smg', every: 0.07, pitch: 0.75, muzzle: 62, shot: { r: 4 } },
    sawedoff: { name: 'DOUBLE BARREL', kind: 'gun', ammo: 3, rate: 0.85, dmg: 9, color: '#a8653a', drop: 6, two: true, speed: 1800, spread: 0.3, pellets: 12, recoil: 1.5, kick: 760, shake: 14, sfx: 'shoot_shotgun', pitch: 0.75, muzzle: 40, flash: 44, shot: { life: 0.26 } },
    burst: { name: 'BURST RIFLE', kind: 'gun', ammo: 10, rate: 0.36, dmg: 11, color: '#5aa7d6', drop: 6, two: true, speed: 2900, spread: 0.018, pellets: 3, burst: 0.05, recoil: 0.6, kick: 90, sfx: 'shoot_rifle', pitch: 1.2, muzzle: 56 },
    crossbow: { name: 'CROSSBOW', kind: 'gun', ammo: 6, rate: 0.6, dmg: 50, color: '#8a5a3a', drop: 6, two: true, speed: 2600, recoil: 0.8, kick: 60, knock: 600, sfx: 'shoot_bow', pitch: 0.75, muzzle: 40, flash: 0, shot: { art: quarrelArt, gravity: 200, r: 6, pierce: 3 } },
    railgun: { name: 'RAILGUN', kind: 'special', ammo: 3, rate: 1.1, dmg: 110, color: '#4de1ff', drop: 3, two: true, beam: 24, knock: 1000, recoil: 1.5, kick: 700, shake: 18, sfx: 'shoot_sniper', pitch: 0.6, muzzle: 66 },
    plasma: { name: 'PLASMA GUN', kind: 'gun', ammo: 14, rate: 0.24, dmg: 24, color: '#6f8dff', drop: 5, two: true, speed: 1250, spread: 0.02, recoil: 0.5, kick: 70, sfx: 'shoot_laser', pitch: 0.7, muzzle: 48, shot: { art: plasmaArt, color: '#7d9bff', r: 12, explode: 62 } },
    missiles: { name: 'HOMING MISSILES', kind: 'gun', ammo: 9, rate: 0.35, dmg: 36, color: '#c23b3b', drop: 3, two: true, speed: 780, spread: 0.35, recoil: 0.7, kick: 110, sfx: 'missile', muzzle: 46, shot: { style: 'rocket', r: 6, explode: 90, homing: 5, trail: true, life: 3 } },
    cluster: { name: 'CLUSTER BOMB', kind: 'gun', ammo: 4, rate: 0.75, dmg: 52, color: '#b8862e', drop: 4, two: true, speed: 1050, lift: 240, recoil: 1.1, kick: 220, sfx: 'shoot_grenade', pitch: 0.75, muzzle: 44, bits: { n: 6, dmg: 7, r: 80 }, shot: { art: grenadeArt, turn: false, r: 11, gravity: 1800, bounces: 999, explode: 130, life: 1 } },
    fireworks: { name: 'MORTAR', kind: 'gun', ammo: 6, rate: 0.6, dmg: 14, color: '#d65a3a', drop: 4, two: true, speed: 1150, spread: 0.28, pellets: 4, lift: 320, recoil: 1, kick: 240, shake: 6, sfx: 'shoot_grenade', pitch: 1.3, muzzle: 42, shot: { art: sparkArt, r: 7, gravity: 1700, explode: 85, trail: true } },
    sonic: { name: 'SHOCK CANNON', kind: 'gun', ammo: 8, rate: 0.5, dmg: 36, color: '#8ff0ff', drop: 4, two: true, speed: 1000, recoil: 1, kick: 320, knock: 1500, shake: 8, sfx: 'boing', pitch: 0.5, vol: 0.7, muzzle: 48, shot: { art: waveArt, color: '#8ff0ff', r: 30, pierce: 99, life: 0.55, reflect: false } },
    toxin: { name: 'TOXIN SPRAYER', kind: 'gun', ammo: 36, rate: 0.1, dmg: 8, color: '#8fd62a', drop: 5, two: true, speed: 520, spread: 0.22, recoil: 0.1, kick: 10, knock: 30, sfx: 'hiss', every: 0.25, vol: 0.5, muzzle: 48, flash: 0, shot: { art: gasArt, color: '#8fd62a', r: 22, life: 0.95, pierce: 99, reflect: false, onHit: t => t.slow?.(1) } },
    vortex: { name: 'BLACK HOLE', kind: 'gun', ammo: 3, rate: 1, dmg: 100, color: '#9a5cff', drop: 3, two: true, speed: 520, recoil: 1.2, kick: 300, shake: 8, sfx: 'laser_charge', vol: 0.7, muzzle: 48, pull: true, shot: { art: holeArt, turn: false, color: '#c49bff', r: 18, explode: 190, life: 1.5, reflect: false } },
    axes: { name: 'THROWING AXES', kind: 'gun', ammo: 8, rate: 0.38, dmg: 38, color: '#b5bfd0', drop: 6, speed: 1450, lift: 150, recoil: 0.3, kick: 0, knock: 520, sfx: 'throw', pitch: 0.8, muzzle: 28, flash: 0, shot: { art: spinning(hatchet, 18), turn: false, gravity: 1500, r: 13 } },
    shuriken: { name: 'SHURIKEN', kind: 'gun', ammo: 12, rate: 0.26, dmg: 9, color: '#aab4c6', drop: 6, speed: 1700, spread: 0.13, pellets: 3, recoil: 0.2, kick: 0, knock: 110, sfx: 'throw', pitch: 1.5, muzzle: 28, flash: 0, shot: { art: spinning(star, 30), turn: false, r: 9, bounces: 1, life: 1.6 } },
    katana: { name: 'KATANA', kind: 'melee', ammo: 20, rate: 0.19, dmg: 19, color: '#eef3fb', drop: 6, reach: 72, knock: 380, lunge: 430, deflect: 1, sfx: 'swing', pitch: 1.25 },
    daggers: { name: 'DAGGERS', kind: 'melee', ammo: 28, rate: 0.11, dmg: 13, color: '#c4cede', drop: 6, reach: 52, knock: 170, lunge: 150, sfx: 'swing', pitch: 1.6 },
    battleaxe: { name: 'BATTLE AXE', kind: 'melee', ammo: 8, rate: 0.62, dmg: 48, color: '#b03a32', drop: 5, two: true, reach: 82, knock: 1000, lunge: 240, sfx: 'whoosh', pitch: 1.1 },
    scythe: { name: 'SCYTHE', kind: 'melee', ammo: 11, rate: 0.46, dmg: 33, color: '#7a5cb0', drop: 5, two: true, reach: 106, knock: 520, lunge: 180, sfx: 'whoosh', pitch: 1.4 },
    bat: { name: 'SPIKED BAT', kind: 'melee', ammo: 14, rate: 0.36, dmg: 25, color: '#8a5a34', drop: 6, reach: 68, knock: 1500, lunge: 220, deflect: 1, sfx: 'swing', pitch: 0.8 },
    chainsaw: { name: 'CHAINSAW', kind: 'melee', ammo: 60, rate: 0.06, dmg: 6, color: '#e0622a', drop: 4, two: true, reach: 84, knock: 40, lunge: 30, thrust: true, grind: true, sfx: 'shoot_saw', every: 0.14, vol: 0.5, pitch: 0.6 },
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
    if (w.beam) return laser(w, tip, aim, team, mult)
    if (id === 'lightning') return lightning(w, tip, aim, team, mult)
    if (id === 'boomerang') return throwBoomerang(w, tip, aim, team, mult)
    if (w.flash !== 0) Fx.flash(tip.x, tip.y, w.flash ?? 20, id === 'ice' ? w.color : undefined)
    const a = Math.atan2(aim.y, aim.x), n = w.pellets ?? 1
    for (let i = 0; i < n; i++) {
      const b = a + rnd(-1, 1) * (w.spread ?? 0), v = w.speed * (n > 1 && !w.burst ? rnd(0.85, 1.1) : 1)
      const fire = () => {
        const s = Shot.spawn(tip.x, tip.y, Math.cos(b) * v, Math.sin(b) * v - (w.lift ?? 0), { team, dmg: w.dmg * mult, knock: w.knock ?? 200, ...w.shot })
        if (w.bits) s.onEnd = () => scatter(w, s, mult)
        if (w.pull) vortex(s)
      }
      if (w.burst && i) Game.world.later(w.burst * i, fire)
      else fire()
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
      case 'revolver':
        p([-5, -4, 4, -4, 1, 12, -9, 11], WOOD)
        b(8, -10, 28, 6, c)
        b(-6, -11, 14, 10, darker(c, 0.35), 2)
        dot(2, -5.5, 5, c)
        p([-6, -10, -11, -15, -8, -8], DARK)
        break
      case 'akimbo':
        for (const [dx, dy] of [[10, 5], [0, 0]]) {
          p([dx - 5, dy - 3, dx + 4, dy - 3, dx + 1, dy + 11, dx - 8, dy + 10], DARK)
          b(dx - 6, dy - 10, 30, 8, c)
        }
        break
      case 'minigun':
        b(-24, -10, 30, 17, DARK, 4)
        b(-16, -18, 22, 8, c, 3)
        for (const y of [-8, -3, 2]) b(6, y, 54, 4, y + 3 ? c : STEEL, 1)
        b(20, -10, 6, 17, DARK)
        b(50, -10, 7, 17, DARK)
        line(ctx, [-14, 6, -20, 16, -10, 20], '#d9b24a', 5)
        break
      case 'sawedoff':
        p([-22, 1, -2, -8, 4, 2, -20, 11], WOOD)
        b(0, -10, 34, 6, STEEL)
        b(0, -4, 34, 6, darker(STEEL, 0.3))
        b(8, 0, 14, 5, c)
        break
      case 'burst':
        p([-24, -7, -8, -9, -8, 3, -24, 5], c)
        b(-8, -11, 36, 12, DARK, 3)
        b(28, -8, 26, 5, STEEL, 1)
        p([6, 1, 15, 1, 12, 15, 3, 15], c)
        b(2, -17, 16, 6, c)
        break
      case 'crossbow':
        p([-24, -4, 0, -6, 0, 3, -24, 8], WOOD)
        b(-4, -5, 38, 7, c)
        rod([18, -26, 32, -12, 34, 0, 32, 10, 18, 22], '#8d96aa', 4)
        line(ctx, [18, -26, 0, -3, 18, 22], '#eef1f8', 1.5)
        line(ctx, [0, -6, 40, -6], STEEL, 3)
        break
      case 'railgun':
        p([-26, -10, -2, -13, -2, 4, -26, 8], DARK)
        b(-4, -15, 70, 5, '#d8dde6')
        b(-4, -2, 70, 5, '#d8dde6')
        for (const x of [8, 24, 40, 56]) b(x, -10, 6, 8, c, 1)
        glow(ctx, 66, -6, 24, c)
        break
      case 'plasma':
        p([-6, -2, 4, -2, 1, 12, -9, 11], DARK)
        b(-18, -14, 34, 15, '#39415c', 5)
        dot(2, -7, 6.5, c)
        for (const y of [-15, -3]) p([16, y, 44, y + 3, 44, y + 6, 16, y + 6], '#6b7694')
        glow(ctx, 40, -6, 20, c)
        break
      case 'missiles':
        p([-4, 0, 6, 0, 4, 13, -5, 13], DARK)
        b(-20, -20, 50, 22, '#4b5563', 3)
        for (const y of [-14.5, -4]) { dot(32, y, 5, DARK); dot(33, y, 2.5, c) }
        b(-10, -26, 16, 6, c)
        break
      case 'cluster':
        p([-22, -5, -6, -7, -6, 3, -22, 9], DARK)
        b(-8, -12, 24, 15, '#5a6148', 3)
        b(16, -14, 30, 17, c, 4)
        for (const x of [23, 31, 39]) dot(x, -5.5, 2.5, DARK)
        break
      case 'fireworks':
        b(-20, -12, 60, 16, '#4b5563', 5)
        b(34, -15, 9, 22, c, 2)
        b(-24, -9, 8, 10, DARK)
        p([-2, 4, 8, 4, 5, 15, -4, 15], DARK)
        break
      case 'sonic':
        p([-6, -2, 4, -2, 1, 12, -9, 11], DARK)
        b(-18, -11, 32, 13, '#5b6478', 4)
        p([14, -8, 44, -20, 44, 11, 14, -1], c)
        p([44, -20, 49, -16, 49, 7, 44, 11], DARK)
        break
      case 'toxin':
        dot(-12, 5, 10, c)
        p([-4, -2, 6, -2, 3, 11, -7, 10], DARK)
        b(-10, -10, 36, 9, '#59614e', 3)
        p([26, -9, 40, -12, 50, -14, 50, 3, 40, 0, 26, -2], '#8b947c')
        glow(ctx, 52, -6, 14, c, 0.7)
        break
      case 'vortex':
        p([-6, -2, 4, -2, 1, 12, -9, 11], DARK)
        b(-20, -12, 34, 15, '#2b2440', 4)
        p([14, -14, 34, -18, 46, -12, 30, -10, 30, 0, 46, 3, 34, 9, 14, 4], c)
        glow(ctx, 40, -5, 26, c)
        dot(40, -5, 6, '#08040f')
        break
      case 'axes':
        ctx.translate(10, -4)
        ctx.rotate(-0.5)
        hatchet(ctx)
        break
      case 'shuriken':
        ctx.translate(10, -3)
        star(ctx)
        break
      case 'katana':
        p([6, -3, 50, -6, 76, -12, 56, 0, 6, 3], c)
        line(ctx, [10, 1, 52, -2], darker(c, 0.35), 2)
        b(2, -8, 4, 16, '#caa24a')
        b(-18, -3.5, 20, 7, DARK)
        for (const x of [-14, -8, -2]) line(ctx, [x - 2, -2, x + 2, 2], '#b03a32', 2)
        break
      case 'daggers':
        for (const [dx, dy] of [[10, 8], [0, 0]]) {
          p([dx + 6, dy - 4, dx + 30, dy - 2, dx + 40, dy, dx + 30, dy + 3, dx + 6, dy + 4], c)
          b(dx + 3, dy - 7, 4, 14, DARK, 1)
          b(dx - 8, dy - 3, 11, 6, WOOD)
        }
        break
      case 'battleaxe':
        rod([-20, 0, 58, 0], WOOD, 5)
        for (const s of [-1, 1]) {
          p([38, s * 3, 28, s * 26, 48, s * 32, 66, s * 24, 56, s * 3], STEEL)
          line(ctx, [31, s * 26, 48, s * 31, 63, s * 24], '#ffffff', 2.5)
        }
        b(36, -5, 22, 10, c)
        break
      case 'scythe':
        rod([-26, 4, 20, 0, 66, 2], '#3a3140', 5)
        p([60, 6, 76, -2, 72, -22, 52, -42, 26, -50, 48, -30, 56, -12], STEEL)
        line(ctx, [72, -20, 52, -40, 30, -48], c, 3)
        break
      case 'bat':
        p([-14, -3, 16, -4, 56, -9, 66, -5, 66, 5, 56, 9, 16, 4, -14, 3], c)
        for (const x of [34, 46, 58]) for (const s of [-1, 1]) p([x - 3, s * 7, x + 3, s * 7, x, s * 15], STEEL)
        b(-16, -4.5, 16, 9, DARK)
        break
      case 'chainsaw': {
        const j = (Game.arena?.world.time ?? 0) * 60 % 7
        b(22, -10, 58, 14, STEEL, 7)
        for (let x = 26; x < 76; x += 7) for (const y of [-12, 6]) line(ctx, [x + j * 0.8, y, x + j * 0.8 + 3, y], EDGE, 4)
        b(-18, -15, 42, 22, c, 5)
        b(-12, -21, 26, 5, DARK)
        dot(2, -4, 5, DARK)
        break
      }
    }
    ctx.restore()
  },
}
