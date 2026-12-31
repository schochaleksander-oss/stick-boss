// Online play in two real browsers through the real room service:  node web/tests/net.mjs [boss=0] [secs=25] [out=shots/web/net.png]
// Host makes a room, guest joins by link, both play as bots; the two fights must stay equal. Then the guest leaves.
// base=https://... tests a published page.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve } from './serve.mjs'

const opt = { boss: '0', secs: '25', out: '', base: '' }
for (const a of process.argv.slice(2)) { const i = a.indexOf('='); opt[a.slice(0, i)] = a.slice(i + 1) }
const server = await serve(0, '127.0.0.1'), base = opt.base || `http://127.0.0.1:${server.address().port}/`
const sleep = s => new Promise(r => setTimeout(r, s * 1000)), errors = [], open = []
async function browser(name, size) {
  const dir = mkdtempSync(join(tmpdir(), 'stickboss-'))
  const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--mute-audio', 'about:blank'])
  const b = { dir, chrome }
  open.push(b)
  const url = await new Promise((ok, bad) => { let s = ''; chrome.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]) }); setTimeout(() => bad(new Error('no Chrome')), 20000) })
  const ws = new WebSocket(url), waits = new Map()
  let id = 0, session
  await new Promise(r => { ws.onopen = r })
  b.send = (method, params = {}) => new Promise((ok, bad) => { waits.set(++id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId: session })) })
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.id) { const p = waits.get(m.id); waits.delete(m.id); m.error ? p.bad(new Error(m.error.message)) : p.ok(m.result) }
    if (m.method === 'Runtime.exceptionThrown') errors.push(name + ': ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text))
  }
  const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' })
  session = (await b.send('Target.attachToTarget', { targetId, flatten: true })).sessionId
  await b.send('Runtime.enable'); await b.send('Page.enable')
  await b.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: true })
  b.go = u => b.send('Page.navigate', { url: base + u })
  b.run = async code => { const r = await b.send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(name + ': ' + r.exceptionDetails.exception?.description); return r.result.value }
  b.until = async (code, secs, what) => { for (let i = 0; i < secs * 5; i++) { if (await b.run(code).catch(() => false)) return; await sleep(0.2) } throw new Error(`${name}: ${what} did not happen. Screen: ` + await b.run('document.querySelector("#ui").innerText')) }
  return b
}
let bad = 0
const check = (ok, text) => { console.log((ok ? 'ok   ' : 'BAD  ') + text); if (!ok) bad++ }
try {
  const [h, g] = await Promise.all([browser('host', { width: 844, height: 390 }), browser('guest', { width: 780, height: 360 })])
  await h.go('?bot&fixed')
  await h.until('!!window.StickBoss && !!document.querySelector("[data-act=online]")', 15, 'menu')
  await h.run('document.querySelector("[data-act=online]").click(); document.querySelector("[data-act=host]").click()')
  await h.until('StickBoss.Net.role === "host"', 20, 'room')
  const code = await h.run('StickBoss.Net.code')
  await g.go(`?bot&fixed&room=${code}`)
  await g.until('window.StickBoss?.Net.role === "guest"', 25, 'join')
  await h.until('StickBoss.Net.count === 2', 5, 'friend in the room')
  check(true, 'guest joined by link')
  // notes a checksum per tick on both sides, counts new starts after a mismatch
  const spy = `(() => { const N = StickBoss.Net, old = N._frame; window.sums = {}; window.fights = new Set(); N._frame = function (a, m) { const r = old.call(this, a, m); fights.add(this._fight); window.last = this._tick; if (this._tick % 40 === 1) sums[this._tick] = m[a.fighters.length]; return r } })()`
  await h.run(spy); await g.run(spy)
  await h.run(`StickBoss.Net.start(${+opt.boss})`)
  await g.until('StickBoss.Game.arena?.state === "fight"', 15, 'fight')
  await sleep(+opt.secs)
  const pics = opt.out ? await Promise.all([h, g].map(b => b.send('Page.captureScreenshot', { format: 'png' }))) : []
  pics.forEach((p, i) => writeFileSync(opt.out.replace('.png', i ? '-guest.png' : '-host.png'), Buffer.from(p.data, 'base64')))
  const see = '({ last, fights: fights.size, n: Object.keys(sums).length, hp: StickBoss.Game.arena.boss.hp, state: StickBoss.Game.arena.state, me: StickBoss.Game.me, q: StickBoss.Net._queue.length })'
  const [a, b] = await Promise.all([h.run(see), g.run(see)])
  console.log('host ', JSON.stringify(a), '\nguest', JSON.stringify(b))
  check(a.fights === 1 && b.fights === 1 && b.n > 10, `${b.n} checksums equal, no new start needed`)
  check(Math.abs(a.last - b.last) < 24, `guest is ${a.last - b.last} ticks (of 25 ms) behind`)
  check(a.me === 0 && b.me === 1, 'each has the own fighter')
  if (a.state === 'fight') {
    await h.run('StickBoss.Game.pause(true)')
    await g.until('!!document.querySelector(".note")', 5, 'pause note')
    const t = await g.run('last'); await sleep(1)
    check(await g.run('last') - t < 12, 'host pause stops the guest')
    await h.run('StickBoss.Game.pause(false)')
    await g.until(`last > ${t} + 40`, 5, 'going on')
  }
  await g.run('StickBoss.Net.leave(); StickBoss.Game.toMenu()')
  await h.until('StickBoss.Net.count === 1', 8, 'seeing the guest leave')
  await sleep(0.5)
  check(await h.run('StickBoss.Game.arena.fighters[1].dead'), 'host goes on without the guest')
} catch (e) { check(false, e.message) } finally {
  for (const b of open) { await b.send?.('Browser.close').catch(() => {}); b.chrome.kill() }
  server.close()
  await sleep(0.5)
  for (const b of open) try { rmSync(b.dir, { recursive: true, force: true, maxRetries: 3 }) } catch { /* Windows cleans temp */ }
}
if (errors.length) check(false, 'page errors:\n' + [...new Set(errors)].join('\n'))
console.log(bad ? 'NET BAD' : 'NET OK')
process.exit(bad ? 1 : 0)
