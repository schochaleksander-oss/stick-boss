// Double jump and shield rules, no browser:  node web/tests/moves.mjs
import assert from 'node:assert/strict'
const ctx = () => new Proxy({}, { get: (t, k) => k in t ? t[k] : () => k === 'measureText' ? { width: 10 } : { addColorStop() {} } })
globalThis.document = { createElement: () => ({ getContext: ctx }) }
const { Game, COLORS } = await import('../js/core/game.js')
const a = await Game.startFight(0, { seed: 1, players: [{ color: COLORS[0], device: 'net' }] })
const f = a.fighters[0], JUMP = 9, SHIELD = 33, NONE = 1 // 1 = stand still
let bits = NONE
const run = (secs, each = () => {}) => { for (let i = 0; i < secs * 120; i++) { a.boss.x = 9000; f._invul = 9; f.input.unpack([bits, 0]); a.step(1 / 120); each() } }
f.input.unpack([JUMP, 0]); assert(f.input.jump, 'jump bit')
f.input.unpack([SHIELD, 0]); assert(f.input.block, 'shield bit')
f.input.unpack([NONE, 0])
run(3); assert(f.floor, 'stands')
const y0 = f.y
const height = jumps => { f.y = y0; f.vy = 0; run(0.3); let top = y0; const s = () => { top = Math.min(top, f.y) }
  for (let j = 0; j < jumps; j++) { bits = JUMP; run(0.15, s); bits = NONE; run(0.05, s) } // quick, before he can land on the ledge
  run(2, s); assert(f.floor, 'lands again'); return y0 - top }
const one = height(1), two = height(2), three = height(3)
console.log('jump px', one | 0, two | 0, three | 0)
assert(two > one * 1.2, 'second jump goes higher'); assert(three < two * 1.1, 'no third jump')
let up = 0, starts = 0, was = false
const count = () => { if (f.blocking) up++; if (f.blocking && !was) starts++; was = f.blocking }
bits = SHIELD; run(5, count)
console.log('held 5 s: up', up / 120, 's, starts', starts)
assert(up / 120 < 0.9 && starts === 1, 'holding gives one short shield')
bits = NONE; run(0.1); up = 0; bits = SHIELD; run(0.3, count); assert(up > 0, 'works again after the wait')
bits = NONE; run(0.1); up = 0; bits = SHIELD; run(0.3, count); assert.equal(up, 0, 'not ready right after use')
console.log('MOVES OK')
