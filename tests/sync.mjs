// Online play needs the same fight on every phone:  node web/tests/sync.mjs [boss ...]
// Runs each fight twice in one go with the same buttons, but other picture quality, frame times and random looks. Both must stay equal.
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const run = (n, v) => new Promise(ok => execFile(process.execPath, [fileURLToPath(import.meta.url), '--child', n, v], { maxBuffer: 1e8, timeout: 60000 }, (error, stdout, stderr) => ok({ status: error ? 1 : 0, stdout, stderr })))
const names = process.argv.slice(2)
if (names[0] !== '--child') {
  let bad = 0
  const queue = names.length ? names : ['brute', 'snake', 'spider', 'yeti', 'golem', 'gunship', 'eye', 'god']
  await Promise.all([0, 1, 2].map(async () => { for (let n; (n = queue.shift());) {
    const [a, b] = await Promise.all([run(n, '0'), run(n, '1')])
    const x = a.stdout.trim().split('\n'), y = b.stdout.trim().split('\n'), at = x.findIndex((l, i) => l !== y[i])
    const ok = !a.status && !b.status && at < 0 && x.length === y.length && x.length > 50
    if (!ok) bad++
    console.log(ok ? `SYNC OK  ${n}: ${x.length} checks, ${x.at(-1)}` : `SYNC BAD ${n}: differs at check ${at}: ${x[at]} / ${y[at]} ${a.stderr}${b.stderr}`)
  } }))
  process.exit(bad ? 1 : 0)
}
const [, name, v] = names, other = v === '1'
const ctx = () => new Proxy({ globalAlpha: 1 }, { get: (t, k) => k in t ? t[k] : () => k === 'measureText' ? { width: 10 } : { addColorStop() {} } })
globalThis.document = { createElement: () => ({ getContext: ctx }) }
const { Game, BOSSES, COLORS } = await import('../js/core/game.js')
const { checksum } = await import('../js/core/sim.js')
if (other) { Game.quality = 0; Game.save.shake = 0; for (let i = 0; i < 77; i++) Math.random() }
const a = await Game.startFight(BOSSES.findIndex(b => b.id === name), { seed: 4711, players: COLORS.slice(0, 3).map(color => ({ color, device: 'net' })) })
// buttons: own small generator, pressed at random, aimed at the boss most of the time
let s = 99
const r = n => (s = Math.imul(s, 1103515245) + 12345 & 0x7fffffff) % n
const c = ctx(), hold = [[1, 0], [1, 0], [1, 0]]
for (const f of a.fighters) f.lives = 40
for (let i = 0; i < 150 * 120; i++) {
  if (i % 3 === 0) a.fighters.forEach((f, n) => {
    if (r(8) === 0) {
      const p = a.boss.aimPoint(), o = f.center(), aim = Math.round(Math.atan2(p.y - o.y, p.x - o.x) / Math.PI / 2 * 1024) & 1023
      hold[n] = [r(3) | (r(2) && 8) | (r(4) && 16) | (!r(9) && 32) | (!r(20) && 64) | (!r(9) && 4), aim]
    }
    f.input.unpack(hold[n])
  })
  a.step(1 / 120)
  if (i % (other ? 5 : 9) === 0) { a.look(other ? 0.05 : 0.016); a.draw(c, other ? 800 : 1920, other ? 370 : 1080) }
  if (i % 120 === 0) console.log(checksum(a), a.state, a.boss.phase, Math.round(a.boss.hp))
}
