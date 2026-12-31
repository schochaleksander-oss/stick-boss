// Page setup, sizes, and the frame loop.
import { Game } from './core/game.js'
import { Devices } from './core/input.js'
import { Fx } from './core/fx.js'
import { Net } from './core/net.js'
import { P } from './core/util.js'
import { Sfx } from './audio.js'
import { UI } from './ui/ui.js'

const STEP = 1 / 120
const root = document.getElementById('root'), cv = document.getElementById('game'), ctx = cv.getContext('2d', { alpha: false })
const small = document.createElement('canvas'), bloom = small.getContext('2d', { alpha: false })
const tiny = document.createElement('canvas'), wide = tiny.getContext('2d', { alpha: false })
const query = new URLSearchParams(location.search)
let vignette

function resize() {
  const iw = innerWidth, ih = innerHeight
  // A phone held upright still shows the game sideways, also when its rotation is locked.
  const turned = ih > iw && matchMedia('(pointer: coarse)').matches
  const w = turned ? ih : iw, h = turned ? iw : ih
  root.style.width = w + 'px'
  root.style.height = h + 'px'
  root.style.transform = turned ? `translateX(${iw}px) rotate(90deg)` : ''
  Devices.screen = { w, h }
  Devices.toScreen = turned ? (x, y) => P(y, iw - x) : (x, y) => P(x, y)
  const d = Math.min(devicePixelRatio || 1, [540, 760, 1080][Game.quality] / h)
  cv.width = Math.round(w * d)
  cv.height = Math.round(h * d)
  small.width = cv.width >> 2
  small.height = cv.height >> 2
  tiny.width = cv.width >> 4
  tiny.height = cv.height >> 4
  vignette = ctx.createRadialGradient(cv.width / 2, cv.height / 2, cv.height * 0.5, cv.width / 2, cv.height / 2, cv.width * 0.66)
  vignette.addColorStop(0, 'rgba(5,4,14,0)')
  vignette.addColorStop(1, 'rgba(5,4,14,0.5)')
}

// Bright spots shine: a small copy, darks pushed down, added back soft.
function shine() {
  bloom.globalCompositeOperation = 'copy'
  bloom.drawImage(cv, 0, 0, small.width, small.height)
  bloom.globalCompositeOperation = 'multiply'
  bloom.drawImage(small, 0, 0)
  bloom.drawImage(small, 0, 0)
  wide.globalCompositeOperation = 'copy'
  wide.drawImage(small, 0, 0, tiny.width, tiny.height)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = 0.22
  ctx.drawImage(small, 0, 0, cv.width, cv.height)
  ctx.globalAlpha = 0.3
  ctx.drawImage(tiny, 0, 0, cv.width, cv.height)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

function draw() {
  const W = cv.width, H = cv.height, a = Game.arena
  if (a) {
    const v = a.draw(ctx, W, H), d = W / Devices.screen.w
    Devices.cam = { s: v.s / d, ox: v.ox / d, oy: v.oy / d }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (Game.quality > 0) shine()
    ctx.fillStyle = vignette
    ctx.fillRect(0, 0, W, H)
    if (Devices.last === 'touch' && !Game.paused && (a.state === 'fight' || a.state === 'intro')) {
      ctx.setTransform(d, 0, 0, d, 0, 0)
      Devices.draw(ctx)
    }
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#12121c'
    ctx.fillRect(0, 0, W, H)
  }
}

let last = 0, acc = 0, slowFrames = 0, frames = 0
function frame(now) {
  requestAnimationFrame(frame)
  const real = Math.min((now - last) / 1000, 0.05)
  last = now
  Devices.frame()
  const a = Game.arena
  if (a && (!Game.paused || Net.role === 'guest')) { // a guest's menu does not stop the others
    if (Net.role) Net.advance(a, real)
    else {
      acc += real * Fx.timeScale(real)
      while (acc >= STEP && Game.arena === a) { acc -= STEP; a.step(STEP) }
    }
    a.look(real)
    // Too slow for this device: a smaller picture. Checked over 2 s, only downwards.
    if (real > 0.024) slowFrames++
    if (++frames >= 120) {
      if (slowFrames > 60 && Game.quality > 0 && !query.has('fixed')) { Game.quality--; resize() }
      frames = slowFrames = 0
    }
  }
  draw()
  Game.ui.frame(real)
}

Game.load()
addEventListener('resize', resize)
resize()
Devices.listen(cv)
if (matchMedia('(pointer: coarse)').matches) Devices.last = 'touch'
document.addEventListener('visibilitychange', () => { if (document.hidden) Game.pause(true) })
for (const e of ['pointerup', 'keydown']) addEventListener(e, () => Sfx.unlock())
Game.ui = UI
UI.init(document.getElementById('ui'))

// ?boss=brute starts that fight; &bot plays by itself, &players=3, &touch shows the touch controls, &fixed keeps the quality. For tests.
window.StickBoss = { Game, Devices, Net }
Net.bot = query.has('bot')
addEventListener('pagehide', () => Net.leave())
const boss = query.get('boss')
if (query.has('touch')) Devices.last = 'touch'
if (boss) {
  const { BOSSES, COLORS } = await import('./core/game.js')
  if (query.has('bot')) Game.players = COLORS.slice(0, +(query.get('players') || 1)).map(color => ({ color, device: 'bot' }))
  await Game.startFight(BOSSES.findIndex(b => b.id === boss))
} else {
  UI.menu()
  if (/^\d{4}$/.test(query.get('room') || '')) UI.join(query.get('room'))
}
requestAnimationFrame(frame)
