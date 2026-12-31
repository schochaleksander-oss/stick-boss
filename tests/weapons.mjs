// Every weapon against Big Stick and against a player, without a browser:  node web/tests/weapons.mjs
import { readFileSync } from 'node:fs'

const ctx = () => new Proxy({ globalAlpha: 1, globalCompositeOperation: 'source-over' }, {
  get(t, k) {
    if (k in t) return t[k]
    if (typeof k !== 'string') return undefined
    return (...a) => {
      for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`${k}(${a}) got a bad number`)
      if ((k === 'arc' && a[2] < 0) || (k === 'ellipse' && (a[2] < 0 || a[3] < 0))) throw new Error(`${k} with radius below 0`)
      if (k === 'measureText') return { width: 10 }
      if (k.startsWith('create')) return { addColorStop() {} }
    }
  },
  set(t, k, v) {
    if (Number.isNaN(v) || /NaN|undefined/.test(String(v))) throw new Error(`${k} = ${v}`)
    t[k] = v
    return true
  },
})
globalThis.document = { createElement: () => ({ getContext: ctx }) }
let seed = 1
Math.random = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

const { Game } = await import('../js/core/game.js')
const { Weapons } = await import('../js/weapons.js')
const { Sfx } = await import('../js/audio.js')

const swarm = readFileSync(new URL('../../SWARM.md', import.meta.url), 'utf8')
const known = new Set(swarm.split('## Sound names')[1].split('Music:')[0].split(/\s+/))
const played = new Set()
Sfx.play = name => played.add(name)

Game.players = [{ color: '#ffb52e', device: 'bot' }]
const c = ctx(), DT = 1 / 120

async function fight(id) {
  const a = await Game.startFight(0), b = a.boss, f = a.fighters[0]
  b.run((function* () { for (;;) yield 1 }())) // stands still
  b.invulnerable = false
  a.world.crates = [] // nothing in the line of fire
  b.y = 860 // on the floor of the arena
  const input = { poll() {}, aim: { x: 1, y: 0 }, move: 0, attack: false, block: false, jump: false, down: false }
  f.input = input
  let steps = 0
  const step = () => {
    a.step(DT)
    if (steps++ % 8 === 0) { a.look(8 * DT); a.draw(c, 1920, 1080) }
    for (const s of a.world.shots) if (!Number.isFinite(s.x + s.y + s.vx + s.vy)) throw new Error('shot is NaN')
    if (!Number.isFinite(b.hp + f.x + f.y + f.vx + f.vy + f.hp)) throw new Error('NaN')
  }
  for (let i = 0; i < 240; i++) step()
  return { a, b, f, input, step }
}

let bad = 0
for (const [id, w] of Object.entries(Weapons.DATA)) {
  try {
    played.clear()
    // players' side: hold attack until empty
    const { b, f, input, step } = await fight(id)
    const d = w.kind === 'melee' ? (w.thrust ? w.reach : 100) : id === 'flamethrower' ? 200 : 330
    const x = b.aimPoint().x > 700 ? b.aimPoint().x - d : b.aimPoint().x + d
    const hp = b.hp
    f.god = true
    f.give(id)
    input.attack = true
    for (let i = 0; i < 120 * (w.ammo * w.rate + 3); i++) {
      if (f.ammo > 0) { f.x = x; f.vx = 0 }
      else input.attack = false
      const p = b.aimPoint(), m = f.center(), l = Math.hypot(p.x - m.x, p.y - m.y) || 1
      input.aim = { x: (p.x - m.x) / l, y: (p.y - m.y) / l }
      step()
    }
    const dealt = Math.round(hp - b.hp), total = w.ammo * w.dmg * (w.pellets ?? 1) + w.ammo * (w.shock ?? 0)
    if (f.ammo > 0) throw new Error('ammo left ' + f.ammo)
    if (dealt <= 0) throw new Error('no damage')
    if (total < 200 || total > 420) throw new Error('total out of range: ' + total)

    // boss side: team "enemy", no user
    const e = await fight(id)
    const px = 600
    e.f.x = px
    for (let i = 0; i < 120; i++) e.step()
    e.b.x = 1700 // out of the way
    let hurt = 0
    const hit = e.f.takeHit
    e.f.takeHit = function (...v) { const r = hit.apply(this, v); if (r) hurt += v[0]; return r }
    e.f.god = true
    const from = w.kind === 'melee' ? 70 : 200
    for (let n = 0; n < 4; n++) {
      e.f.x = px
      e.f.vx = 0
      const m = e.f.center()
      Weapons.use(id, m.x + from, m.y, { x: -1, y: 0 }, 'enemy', null)
      for (let i = 0; i < 120; i++) e.step()
    }
    if (hurt <= 0) throw new Error('enemy use did not hurt the player')

    for (const angle of [0, Math.PI, -1.2]) Weapons.draw(c, id, 100, 100, angle)
    const unknown = [...played, w.sfx].filter(n => !known.has(n))
    if (unknown.length) throw new Error('unknown sound ' + unknown)
    console.log(`ok   ${id.padEnd(13)} boss -${String(dealt).padEnd(4)} of ${String(total).padEnd(4)} player -${Math.round(hurt)}`)
  } catch (err) {
    bad++
    console.log(`FAIL ${id}: ${err.stack}`)
  }
}
console.log(bad ? `WEAPONS BAD: ${bad}` : `WEAPONS OK: ${Object.keys(Weapons.DATA).length}`)
process.exit(bad ? 1 : 0)
