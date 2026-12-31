// Plays fights with bots, without a browser:  node web/tests/fight.mjs brute snake [players=2] [secs=300] [mortal] [phase=3] [dmg=2]
// No names = all bosses. Runs them side by side. Fails on script errors, NaN in drawing, time-out, or a missed phase.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2), opt = { players: 1, secs: 300, phase: 1, dmg: 1 }
for (const a of args) if (a.includes('=')) { const [k, v] = a.split('='); opt[k] = +v }
const mortal = args.includes('mortal'), names = args.filter(a => !a.includes('=') && a !== 'mortal' && a !== '--child')

if (args.includes('--child')) {
  // ---- fake canvas: takes everything, but bad numbers are errors ----
  const ctx = () => new Proxy({ globalAlpha: 1, globalCompositeOperation: 'source-over' }, {
    get(t, k) {
      if (k in t) return t[k]
      if (typeof k !== 'string') return undefined
      return (...a) => {
        for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`${k}(${a}) got a bad number`)
        if ((k === 'arc' && a[2] < 0) || (k === 'ellipse' && (a[2] < 0 || a[3] < 0))) throw new Error(`${k} with radius below 0`)
        if (k === 'measureText') return { width: 10 }
        if (k.startsWith('create')) return { addColorStop(_, c) { if (/NaN|undefined/.test(c)) throw new Error('bad colour ' + c) } }
      }
    },
    set(t, k, v) {
      if (Number.isNaN(v) || /NaN|undefined/.test(String(v))) throw new Error(`${k} = ${v}`)
      t[k] = v
      return true
    },
  })
  globalThis.document = { createElement: () => ({ getContext: ctx }) }
  let seed = opt.seed || 1
  Math.random = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const { Game, BOSSES, COLORS } = await import('../js/core/game.js')
  const index = BOSSES.findIndex(b => b.id === names[0])
  if (index < 0) throw new Error('no such boss: ' + names[0])
  Game.players = COLORS.slice(0, opt.players).map(color => ({ color, device: 'bot' }))
  let result = null
  Game.ui.result = (won, time) => { result = { won, time } }
  const a = await Game.startFight(index), b = a.boss, c = ctx(), phases = new Set(), began = Date.now()
  for (const f of a.fighters) f.god = !mortal
  let lastHp = b.hp, steps = 0, hits = 0, most = 0
  for (const f of a.fighters) { const hit = f.takeHit; f.takeHit = function (...x) { const r = hit.apply(this, x); if (r) { hits++; most = Math.max(most, x[0]) } return r } }
  while (!result && steps < opt.secs * 120) {
    a.step(1 / 120)
    if (steps++ % 8 === 0) { a.look(8 / 120); a.draw(c, 1920, 1080) }
    phases.add(b.phase)
    if (b.hp < lastHp) b.hp = Math.max(0, b.hp - (lastHp - b.hp) * (opt.dmg - 1))
    if (a.state === 'fight' && b.phase < opt.phase && !b.invulnerable) b.hp = b.maxHp * b.phaseAt[b.phase - 1]
    lastHp = b.hp
    if (!Number.isFinite(b.x + b.y + b.hp)) throw new Error('boss place or hp is NaN')
  }
  for (let i = 0; i < 240; i++) { a.step(1 / 120); if (i % 8 === 0) a.draw(c, 1920, 1080) }
  const ok = mortal ? !!result : !!result?.won && phases.size === b.phaseAt.length + 1
  console.log(`${ok ? 'FIGHT OK ' : 'FIGHT BAD'} ${names[0]}: ${result ? result.won ? 'won' : 'lost' : 'TIME UP'} at ${a.time.toFixed(0)} s, phases ${[...phases]}, boss hp ${b.hp.toFixed(0)}/${b.maxHp}, players hit ${hits}x (hardest ${most}), lives left ${a.fighters.map(f => f.lives)}, ran ${Date.now() - began} ms`)
  process.exit(ok ? 0 : 1)
}

const me = fileURLToPath(import.meta.url), rest = args.filter(a => !names.includes(a))
const queue = names.length ? names : ['brute', 'snake', 'spider', 'yeti', 'golem', 'gunship', 'eye', 'god']
let bad = 0
await Promise.all([0, 1, 2, 3].map(async () => {
  for (let n; (n = queue.shift());) await new Promise(done => {
    const p = spawn(process.execPath, [me, '--child', n, ...rest], { stdio: 'inherit', timeout: 120000 })
    p.on('exit', code => { if (code) { bad++; console.log(`^ ${n} failed (${code})`) } done() })
  })
}))
process.exit(bad ? 1 : 0)
