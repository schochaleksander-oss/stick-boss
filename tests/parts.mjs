// Damage by body part, no browser:  node web/tests/parts.mjs
import assert from 'node:assert/strict'
const ctx = () => new Proxy({}, { get: (t, k) => k in t ? t[k] : () => k === 'measureText' ? { width: 10 } : { addColorStop() {} } })
globalThis.document = { createElement: () => ({ getContext: ctx }) }
const { Game, COLORS } = await import('../js/core/game.js')
const { Combat } = await import('../js/core/combat.js')
const { BOSSES } = await import('../js/core/game.js')
const near = (a, b, what) => assert(Math.abs(a - b) < 0.01, `${what}: ${a}, not ${b}`)
const a = await Game.startFight(0, { seed: 1, players: [{ color: COLORS[0], device: 'net' }] })
const f = a.fighters[0], b = a.boss
for (let i = 0; i < 480; i++) { f._invul = 9; f.input.unpack([1, 0]); a.step(1 / 120) }
const lost = (o, fn) => { const was = o.hp; f._invul = 0; f.guard = 1; fn(); const d = was - o.hp; o.hp = was; f.dead = false; return d }
const p = f.rig.pos, on = (x, y, r = 3) => lost(f, () => Combat.hitCircle(x, y, r, 10, 0, 'enemy'))
const mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2], [, , , leg] = f.rig.limbs()
near(on(p[2].x, p[2].y), 14, 'player head'); near(on(...mid(p[0], p[1])), 10, 'player body'); near(on(...mid(leg[1], leg[2])), 7, 'player leg')
near(on(f.x - 26, f.y - 20), 0, 'beside the legs is air'); near(on(p[2].x + 20, p[2].y - 10), 0, 'past the head is a miss')
assert(f._leg > 0, 'a leg hit makes him limp')
near(on(f.x, f.y - 46, 90), 10, 'a big blow is a body hit')
b.invulnerable = false
const q = b.rig.pos, boss = (x, y) => lost(b, () => Combat.hitCircle(x, y, 3, 10, 0, 'player'))
const line = (ax, ay, bx, by) => lost(b, () => Combat.hitLine(ax, ay, bx, by, 6, 10, 0, 'player'))
near(boss(q[2].x, q[2].y), 16, 'boss head'); near(boss(...mid(q[0], q[1])), 10, 'boss body'); near(boss(q[5].x, q[5].y - 4), 7, 'boss foot')
near(line(q[5].x, q[5].y + 40, q[2].x, q[2].y), 7, 'the part that is met first counts'); near(line(q[2].x, q[2].y - 200, q[0].x, q[0].y), 16, 'head first from above')
near(boss(q[2].x + 60, q[2].y - 20), 0, 'past the boss head is a miss')
near(lost(b, () => Combat.explode(q[2].x, q[2].y, 60, 10, 'player')), 10, 'a blast is no headshot')
// every boss: shapes work before and after the first steps, and the parts are there
for (let i = 0; i < BOSSES.length; i++) {
  const arena = await Game.startFight(i, { seed: 1, players: [{ color: COLORS[0], device: 'net' }] }), parts = new Set()
  for (let n = 0; n < 1200; n++) { arena.fighters[0]._invul = 9; for (const s of arena.boss.shapes()) { assert(Number.isFinite(s.x + s.y + s.r + (s.x2 ?? 0) + (s.y2 ?? 0)), 'shape ' + i); parts.add(s.part ?? 'body') } arena.step(1 / 120) }
  console.log(BOSSES[i].id, [...parts].join(' '))
}
console.log('PARTS OK')
