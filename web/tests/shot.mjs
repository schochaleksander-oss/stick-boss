// Pictures from a real browser (Chrome, hidden), and all page errors:
//   node web/tests/shot.mjs out.png "?boss=brute&bot&fixed" [at=3,8,15] [size=844x390] [touch] [scale=2] [js="code to run after load"]
// Several times = one sheet, two pictures per row. Exit 1 on page errors.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve } from './serve.mjs'

const [out, page = '', ...rest] = process.argv.slice(2), opt = { at: '3', size: '1280x720', scale: '1', js: '' }
for (const a of rest) { const i = a.indexOf('='); opt[i < 0 ? a : a.slice(0, i)] = i < 0 ? true : a.slice(i + 1) }
const [w, h] = opt.size.split('x').map(Number), server = await serve(0, '127.0.0.1'), port = server.address().port
const dir = mkdtempSync(join(tmpdir(), 'stickboss-'))
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required', 'about:blank'])
const url = await new Promise((ok, bad) => {
  let s = ''
  chrome.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]) })
  setTimeout(() => bad(new Error('no Chrome')), 20000)
})
const errors = [], waits = new Map()
let id = 0, ws, session
const send = (method, params = {}) => new Promise((ok, bad) => { waits.set(++id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId: session })) })
const run = async code => {
  const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) errors.push(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
const sleep = s => new Promise(r => setTimeout(r, s * 1000))
try {
  ws = new WebSocket(url)
  await new Promise(r => { ws.onopen = r })
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.id) { const p = waits.get(m.id); waits.delete(m.id); m.error ? p.bad(new Error(m.error.message)) : p.ok(m.result) }
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errors.push(d.exception?.description || d.text) }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '))
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text + ' ' + (m.params.entry.url || ''))
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: +opt.scale, mobile: !!opt.touch })
  if (opt.touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` })
  await sleep(1)
  if (opt.js) { const v = await run(opt.js); if (v !== undefined) console.log('js:', JSON.stringify(v)) }
  const pics = []
  let t = 0
  for (const at of opt.at.split(',').map(Number)) {
    await sleep(Math.max(0, at - t))
    t = at
    pics.push((await send('Page.captureScreenshot', { format: 'png' })).data)
  }
  let png = pics[0]
  if (pics.length > 1) png = await run(`(async () => { const l = await Promise.all(${JSON.stringify(pics)}.map(async d => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); return i })); const W = 800, H = Math.round(800 * l[0].height / l[0].width), c = document.createElement('canvas'); c.width = 2 * W + 6; c.height = Math.ceil(l.length / 2) * (H + 6); const x = c.getContext('2d'); l.forEach((i, n) => x.drawImage(i, n % 2 * (W + 6), (n >> 1) * (H + 6), W, H)); return c.toDataURL('image/png').split(',')[1] })()`)
  writeFileSync(out, Buffer.from(png, 'base64'))
  const info = await run('JSON.stringify({ quality: StickBoss.Game.quality, state: StickBoss.Game.arena?.state, bossHp: StickBoss.Game.arena?.boss.hp })')
  console.log(errors.length ? 'PAGE ERRORS:\n' + [...new Set(errors)].join('\n') : 'PAGE OK', out, info)
} finally {
  await send('Browser.close').catch(() => {})
  chrome.kill()
  server.close()
  await sleep(0.5)
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) } catch { /* Chrome still holds a file: the temp folder is cleaned by Windows */ }
}
process.exit(errors.length ? 1 : 0)
