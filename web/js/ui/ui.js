// Menus and the in-fight screen, as HTML inside #ui. Only % and cq units: #root may be turned.
import { Game, BOSSES, COLORS } from '../core/game.js'
import { Devices } from '../core/input.js'
import { FONT } from '../core/fx.js'
import { Net } from '../core/net.js'
import { Weapons } from '../weapons.js'
import { Sfx } from '../audio.js'
import { Backdrop, LOCK, sign } from './art.js'

const LINES = [
  'He barely felt that. Liar. He felt it.',
  'Your stick man would like a word.',
  'Tip: the pointy end goes in the boss.',
  'So close. For certain values of close.',
  'Gravity won this round.',
  'Have you tried not getting hit?',
  'The boss is telling his friends.',
]

let root, hud, screen = null, back = null, backdrop = null, huds = null
let keys = false, lastPointer = '', triedFull = false, lockUntil = 0
let seats = [null, null, null, null] // device per colour
const padWas = [], padHeld = []

const el = (html) => {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  return t.content.firstChild
}
const btn = (act, label, cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}">${label}</button>`
const time = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`
const canFull = () => !!document.documentElement.requestFullscreen

async function goFull(on = true) {
  try {
    if (!on) return await document.exitFullscreen()
    await document.documentElement.requestFullscreen?.()
    await globalThis.screen.orientation?.lock?.('landscape')
  } catch { /* refused: play as it is */ }
}

/** Replaces the open screen. acts: data-act name -> fn(button). */
function show(name, html, acts, onBack = null) {
  screen?.remove()
  backdrop = null
  screen = el(`<div class="screen s-${name}">${html}</div>`)
  screen.dataset.name = name
  screen.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]')
    if (!b || performance.now() < lockUntil) return
    const act = b.dataset.act
    Sfx.play(act === 'back' ? 'ui_back' : 'ui_ok')
    if (act === 'back') back?.()
    else acts[act]?.(b)
  })
  back = onBack
  root.append(screen)
  ;(screen.querySelector('[data-first]') || screen.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true })
  return screen
}
function close() {
  screen?.remove()
  screen = back = backdrop = null
}

// ---------- menus ----------

function title() {
  const s = show('menu', `
    <canvas class="backdrop" aria-hidden="true"></canvas>
    <h1 class="logo"><span>STICK</span><span>BOSS</span></h1>
    <nav class="row">
      ${btn('players', `PLAYERS <small>${Game.players.length}</small>`, 'grey')}
      <button type="button" class="btn big gold" data-act="play" data-first>PLAY</button>
      ${btn('online', 'ONLINE', 'blue')}
      ${btn('settings', 'SETTINGS', 'grey')}
    </nav>`, {
    play() {
      if (lastPointer === 'touch' && !triedFull) { triedFull = true; goFull() }
      pickBoss()
    },
    players,
    online: () => online(),
    settings: () => settings(title),
  })
  backdrop = new Backdrop(s.querySelector('canvas'))
}

const head = (text, right = '') => `<header>${btn('back', '&#9664; BACK', 'grey small')}<h2>${text}</h2><div class="right">${right}</div></header>`

function pickBoss() {
  const open = Game.save.unlocked
  const cards = BOSSES.map((b, i) => {
    const locked = i >= open, best = Game.save.best[b.id]
    return `<button type="button" class="card" data-act="fight" data-i="${i}" style="--c:${b.color}" ${locked ? 'disabled' : ''}
      ${i === Math.min(open, BOSSES.length) - 1 ? 'data-first' : ''} aria-label="${i + 1}. ${b.title}${locked ? ', locked' : ''}">
      <i>${i + 1}</i>${sign(b.id)}${locked ? LOCK : ''}
      <b>${b.title}</b><em>${locked ? 'Beat the one before' : b.subtitle}</em>
      <span class="best">${best ? 'BEST ' + time(best) : locked ? 'LOCKED' : 'NOT BEATEN'}</span></button>`
  }).join('')
  show('pick', `${head('PICK YOUR BOSS')}<div class="cards">${cards}</div><p class="toast" role="status"></p>`, {
    fight: b => start(+b.dataset.i),
  }, Net.role ? room : title)
}

let loading = false
async function start(index) {
  if (loading) return
  loading = true
  try {
    await (Net.role === 'host' ? Net.start(index) : Game.startFight(index))
  } catch (e) {
    console.warn(e)
    const t = screen?.querySelector('.toast')
    if (t) t.textContent = 'This boss is not ready yet.'
  } finally { loading = false }
}

// ---------- online ----------

let typed = ''
function online(message = '') {
  Net.leave()
  typed = ''
  const s = show('online', `${head('ONLINE')}
    <div class="cols">
      <section class="panel center"><h3>START A ROOM</h3><p>You get a code. Friends type it in on their own phone.</p>${btn('host', 'NEW ROOM', 'gold')}</section>
      <section class="panel center"><h3>JOIN A FRIEND</h3><p class="code" aria-live="polite"></p>
        <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => `<button type="button" data-act="digit" data-n="${n}">${n}</button>`).join('')}<button type="button" data-act="erase" aria-label="Erase">&#9003;</button></div></section>
    </div><p class="toast" role="status"></p>`, {
    host: () => connect(() => Net.host()),
    digit: b => type(b.dataset.n),
    erase: () => type(''),
  }, title)
  s.querySelector('[data-act=host]').focus({ preventScroll: true })
  type('')
  s.querySelector('.toast').textContent = message
}
function type(n) {
  typed = n ? (typed + n).slice(0, 4) : typed.slice(0, -1)
  screen.querySelector('.code').textContent = typed.padEnd(4, '_').split('').join(' ')
  if (n && typed.length === 4) connect(() => Net.join(typed))
}
async function connect(go) {
  show('wait', `<div class="box"><h2>CONNECTING...</h2>${btn('back', 'CANCEL', 'grey')}</div>`, {}, () => online())
  const mine = screen
  try {
    await go()
  } catch (e) {
    console.warn(e)
    if (screen === mine) online(e.message)
  }
}
function room(running = false) {
  const host = Net.role === 'host', n = Net.count
  show('room', `${head('ROOM ' + Net.code)}
    <div class="slots">${COLORS.map((c, i) => `<div class="slot ${i < n ? 'in' : ''}" style="--c:${c}">
      <svg viewBox="0 0 40 60" aria-hidden="true"><circle cx="20" cy="11" r="9"/><path d="M20 21v18l-10 18M20 39l10 18M6 34l14-8 14 8"/></svg>
      <b>P${i + 1}</b><span>${i >= n ? 'EMPTY' : i === Net.you ? 'YOU' : 'FRIEND'}</span></div>`).join('')}</div>
    <p class="hint">${host ? 'Friends: open the game, ONLINE, type <b>' + Net.code + '</b>. Or send them the link.' : running ? 'A fight is on. You are in the next one.' : 'You are in. The host picks the boss.'}</p>
    <div class="row">${host ? `${btn('share', 'SEND LINK', 'blue')}<button type="button" class="btn gold big" data-act="pick" data-first>PICK BOSS</button>` : ''}</div>
    <p class="toast" role="status"></p>`, {
    pick: pickBoss,
    async share(b) {
      const url = location.origin + location.pathname + '?room=' + Net.code
      try {
        if (navigator.share) await navigator.share({ title: 'Stick Boss', url })
        else { await navigator.clipboard.writeText(url); b.textContent = 'COPIED' }
      } catch (e) { if (e.name !== 'AbortError') screen.querySelector('.toast').textContent = url }
    },
  }, () => online())
}
Object.assign(Net, {
  onRoom(running) { if (!Game.arena && (!screen || ['wait', 'room', 'online', 'menu'].includes(screen.dataset.name))) room(running) },
  onGone(why) { Game.toMenu(); online(why) },
  onToast(text, stay = false) {
    root.querySelector('.note')?.remove()
    if (!text) return
    const n = el(`<div class="note" role="status">${text}</div>`)
    root.append(n)
    if (!stay) setTimeout(() => n.remove(), 2500)
  },
})
Game.net = Net

const deviceName = d => d === 'kb' ? 'KEYBOARD' : d === 'touch' ? 'TOUCH' : 'PAD ' + (+d[3] + 1)

function setSeats() {
  const used = seats.map((device, i) => device && { device, color: COLORS[i] }).filter(Boolean)
  Game.players = used.length > 1 ? used : [{ device: 'solo', color: used[0]?.color || COLORS[0] }]
}
function join(device) {
  const i = seats.indexOf(device)
  if (i >= 0) seats[i] = null
  else {
    const free = seats.indexOf(null)
    if (free < 0) return
    seats[free] = device
  }
  Sfx.play(i >= 0 ? 'ui_back' : 'ui_ok')
  setSeats()
  players(screen.contains(document.activeElement) ? document.activeElement.dataset.key : null)
}
function players(focusKey) {
  const slots = seats.map((d, i) => `<button type="button" class="slot ${d ? 'in' : ''}" data-act="leave" data-i="${i}" data-key="s${i}" style="--c:${COLORS[i]}"
      aria-label="Player ${i + 1}: ${d ? deviceName(d) + ', press to leave' : 'empty'}">
      <svg viewBox="0 0 40 60" aria-hidden="true"><circle cx="20" cy="11" r="9"/><path d="M20 21v18l-10 18M20 39l10 18M6 34l14-8 14 8"/></svg>
      <b>P${i + 1}</b><span>${d ? deviceName(d) : 'EMPTY'}</span><small>${d ? 'LEAVE' : ''}</small></button>`).join('')
  const n = seats.filter(Boolean).length
  show('players', `${head('PLAYERS')}
    <div class="slots">${slots}</div>
    <p class="hint">${n > 1 ? n + ' players, one couch.' : '1 player: any touch, key or pad works.'}
      To add more: keyboard press <kbd>Enter</kbd>, pad press <kbd>A</kbd>, or tap the button. Friends need a pad each (one may use touch, one the keyboard).</p>
    <div class="row">
      <button type="button" class="btn blue" data-act="touch" data-key="t">${seats.includes('touch') ? 'TOUCH: LEAVE' : 'JOIN BY TOUCH'}</button>
      <button type="button" class="btn gold" data-act="back" data-key="d" data-first>DONE</button>
    </div>`, {
    touch: () => join('touch'),
    leave: b => { const d = seats[+b.dataset.i]; if (d) join(d) },
  }, title)
  if (typeof focusKey === 'string') screen.querySelector(`[data-key="${focusKey}"]`)?.focus({ preventScroll: true })
}

function settings(from) {
  const slider = (k, label) => `<label><span>${label}</span><input type="range" min="0" max="1" step="0.05" value="${Game.save[k]}" data-k="${k}"><output>${Math.round(Game.save[k] * 100)}</output></label>`
  const fullLabel = () => `FULL SCREEN: ${document.fullscreenElement ? 'ON' : 'OFF'}`
  const s = show('settings', `${head('SETTINGS')}
    <div class="cols">
      <section class="panel">
        ${slider('sfx', 'SOUND')}${slider('music', 'MUSIC')}${slider('shake', 'SHAKE')}
        ${canFull() ? btn('full', fullLabel(), 'blue') : ''}
      </section>
      <section class="panel how">
        <h3>HOW TO PLAY</h3>
        <p><b>Touch</b> Left thumb moves, pull down to drop through a ledge. Right stick aims and attacks, tap it to hit. Buttons: jump, shield, throw.</p>
        <p><b>Keys</b> A D move, W or Space jump, mouse aims, click attacks, right click or Shift is the shield, F throws, Esc pauses.</p>
        <p><b>Pad</b> Sticks move and aim, A jump, X or RT attack, B or LT shield, Y throw, Start pause.</p>
        <p><b>Aim</b> Head and weak spots hurt most, body is normal, arms, legs and tails least. The same goes for you: a leg hit makes you limp.</p>
        <p>Jump again in the air for a flip. The shield is short, then has to load. Raise it just in time to send shots back.</p>
      </section>
    </div>`, {
    full: b => goFull(!document.fullscreenElement).then(() => { b.textContent = fullLabel() }),
  }, from)
  s.addEventListener('input', e => {
    const i = e.target
    Game.save[i.dataset.k] = +i.value
    i.nextElementSibling.value = Math.round(i.value * 100)
    Game.store()
  })
  s.addEventListener('change', () => Sfx.play('ui_move'))
}

// ---------- in the fight ----------

const leaveLabel = () => Net.role === 'host' ? 'ROOM' : Net.role ? 'LEAVE' : 'MENU'
function leaveFight() {
  if (Net.role === 'guest') Net.leave()
  Game.toMenu()
}
function paused() {
  show('pause', `<div class="box"><h2>PAUSED</h2>
    ${btn('resume', 'RESUME', 'gold big')}${Net.role === 'guest' ? '' : btn('retry', 'RETRY', 'blue')}${btn('settings', 'SETTINGS', 'grey')}${btn('menu', leaveLabel(), 'grey')}</div>`, {
    resume: () => Game.pause(false),
    retry: () => start(Game.bossIndex),
    settings: () => settings(paused),
    menu: leaveFight,
  }, () => Game.pause(false))
}

function makeHud(arena) {
  const boss = arena.boss
  Net.onToast('')
  hud.innerHTML = `
    <div class="bossbar" style="--c:${arena.info.color}">
      <b>${arena.info.title}</b>
      <div class="bar"><i class="ghost"></i><i class="fill"></i>${boss.phaseAt.map(p => `<u style="left:${p * 100}%"></u>`).join('')}</div>
    </div>
    <div class="side left"></div><div class="side right"></div>
    <div class="lag" role="status" hidden>WAITING FOR THE HOST...</div>
    <button type="button" class="pause" tabindex="-1" aria-label="Pause"><span></span><span></span></button>`
  const sides = hud.querySelectorAll('.side')
  const fighters = arena.fighters.map((f, i) => {
    const p = el(`<div class="p" style="--c:${f.color}">
      <div class="top">${arena.fighters.length > 1 ? `<b>${i === Game.me ? 'YOU' : 'P' + (i + 1)}</b>` : ''}<span class="lives"><s></s><s></s><s></s></span><span class="wpn"></span></div>
      <div class="bar hp"><i class="fill"></i></div><div class="bar guard"><i class="fill"></i></div></div>`)
    sides[i % 2].append(p)
    const q = s => p.querySelector(s)
    return { f, p, hp: q('.hp .fill'), guard: q('.guard .fill'), lives: p.querySelectorAll('s'), wpn: q('.wpn'), was: {} }
  })
  const b = hud.querySelector('.pause')
  b.addEventListener('click', () => { b.blur(); Sfx.play('ui_ok'); Game.pause(true) })
  huds = { arena, fighters, fill: hud.querySelector('.bossbar .fill'), ghost: hud.querySelector('.ghost'), boss: -1 }
  updateHud()
}
function dropHud() {
  huds = null
  hud.innerHTML = ''
}
const scale = v => `scaleX(${Math.max(0, Math.min(1, v))})`
function updateHud() {
  hud.querySelector('.lag').hidden = !Net.waiting
  const h = huds, b = h.arena.boss, share = Math.ceil(b.hp / b.maxHp * 500) / 500
  if (share !== h.boss) {
    h.boss = share
    h.fill.style.transform = h.ghost.style.transform = scale(share)
  }
  for (const u of h.fighters) {
    const f = u.f, w = u.was
    const hp = Math.ceil(f.hp), guard = Math.round(f.guard * 40) / 40, lives = Math.max(0, f.lives)
    const wpn = f.weapon ? `${Weapons.DATA[f.weapon].name} <b>${f.ammo}</b>` : 'FISTS'
    if (w.hp !== hp) {
      u.hp.style.transform = scale((w.hp = hp) / 100)
      u.p.classList.toggle('weak', hp <= 30 && !f.dead)
    }
    if (w.guard !== guard) {
      u.guard.style.transform = scale(w.guard = guard)
      u.guard.classList.toggle('low', guard < 1 && !f.blocking)
    }
    if (w.lives !== lives) {
      w.lives = lives
      u.lives.forEach((s, i) => s.classList.toggle('gone', i >= lives))
      u.p.classList.toggle('out', !lives && f.dead)
    }
    if (w.wpn !== wpn) u.wpn.innerHTML = w.wpn = wpn
  }
}

// ---------- keys and pads ----------

const controls = () => screen ? [...screen.querySelectorAll('button:not(:disabled), input')] : []
/** Layout place, so a turned page and tilted cards do not confuse it. */
function middle(e) {
  let x = e.offsetWidth / 2, y = e.offsetHeight / 2
  for (let n = e; n; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop }
  return { x, y }
}
function move(dx, dy) {
  const all = controls(), cur = document.activeElement
  if (!all.includes(cur)) return all[0]?.focus()
  if (dx && cur.type === 'range') {
    cur.value = +cur.value + dx * 0.1
    cur.dispatchEvent(new Event('input', { bubbles: true }))
    return Sfx.play('ui_move')
  }
  const a = middle(cur)
  let best = null, score = 1e9
  for (const e of all) {
    const b = middle(e), along = (b.x - a.x) * dx + (b.y - a.y) * dy, side = Math.abs((b.x - a.x) * dy) + Math.abs((b.y - a.y) * dx)
    if (e !== cur && along > 8 && along + side * 2.5 < score) { best = e; score = along + side * 2.5 }
  }
  if (best) { best.focus(); Sfx.play('ui_move') }
}
function ok() {
  const cur = document.activeElement
  if (!controls().includes(cur)) controls()[0]?.focus()
  else if (cur.tagName === 'BUTTON') cur.click()
}
function goBack() {
  if (!back || performance.now() < lockUntil) return
  Sfx.play('ui_back')
  back()
}
function useKeys(on) {
  keys = on
  root.classList.toggle('keys', on)
}
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
function onKey(e) {
  if (!screen) return
  const name = screen.dataset.name
  if (ARROWS[e.code]) {
    e.preventDefault()
    useKeys(true)
    move(...ARROWS[e.code])
  } else if (name === 'online' && /^(Digit|Numpad)\d$/.test(e.code)) {
    if (!e.repeat) type(e.code.at(-1))
  } else if (name === 'online' && e.code === 'Backspace') type('')
  else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
    e.preventDefault() // no native click: a jump key still held must not press anything
    if (e.repeat) return
    useKeys(true)
    if (name === 'players' && e.code !== 'Space' && !seats.includes('kb')) join('kb')
    else ok()
  } else if (e.code === 'Escape') {
    // with the pause screen open, input.js itself resumes
    if (name === 'pause' && Game.arena) return
    e.stopImmediatePropagation()
    if (!e.repeat) goBack()
  }
}
function pollPads() {
  for (let i = 0; i < 4; i++) {
    const p = Devices.pad(i)
    if (!p) { padWas[i] = null; continue }
    const b = n => !!p.buttons[n]?.pressed, [x = 0, y = 0] = p.axes
    const now = [b(14) || x < -0.6, b(15) || x > 0.6, b(12) || y < -0.6, b(13) || y > 0.6, b(0), b(1)]
    const was = padWas[i] || now // held when first seen: not a press
    padWas[i] = now
    if (!screen) continue
    const press = n => now[n] && !was[n]
    ;['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].forEach((k, n) => {
      // a held direction repeats
      if (press(n)) padHeld[i] = performance.now() + 400
      else if (!(now[n] && performance.now() > padHeld[i])) return
      else padHeld[i] = performance.now() + 140
      useKeys(true)
      move(...ARROWS[k])
    })
    const dev = 'pad' + i, players_ = screen.dataset.name === 'players'
    if (press(4)) {
      useKeys(true)
      if (players_ && !seats.includes(dev)) join(dev)
      else ok()
    } else if (press(5)) {
      if (players_ && seats.includes(dev)) join(dev)
      else goBack()
    }
  }
}

export const UI = {
  init(el_) {
    root = el_
    root.style.setProperty('--font', FONT)
    hud = el('<div class="hud"></div>')
    root.append(hud)
    addEventListener('keydown', onKey, true)
    addEventListener('keyup', e => { if (screen && e.code === 'Space') e.preventDefault() }, true)
    addEventListener('pointerdown', e => { lastPointer = e.pointerType; useKeys(false) }, true)
    // touches on menus count too
    root.addEventListener('pointerdown', e => { Devices.last = e.pointerType === 'touch' ? 'touch' : 'kb' })
  },
  menu() {
    dropHud()
    Net.role ? room() : title()
    Sfx.music('menu')
  },
  join(code) { connect(() => Net.join(code)) },
  fight(arena) {
    close()
    root.querySelectorAll('.intro, .go').forEach(e => e.remove())
    makeHud(arena)
  },
  intro(info) {
    root.append(el(`<div class="intro" style="--c:${info.color}" role="status"><b>${info.title}</b><em>${info.subtitle}</em></div>`))
  },
  endIntro() {
    root.querySelector('.intro')?.remove()
    const go = el('<div class="go" role="status">FIGHT!</div>')
    go.addEventListener('animationend', () => go.remove())
    root.append(go)
  },
  result(won, took, record) {
    const last = Game.bossIndex === BOSSES.length - 1, boss = Game.arena.boss
    root.querySelectorAll('.intro, .go').forEach(e => e.remove())
    dropHud()
    const body = won
      ? `<h2>${last ? 'YOU BEAT THEM ALL' : 'YOU WIN!'}</h2>
         <p class="stat">${time(took)}</p>${record ? '<p class="record">NEW RECORD!</p>' : ''}${Game.arena.crits ? `<p class="crits">${Game.arena.crits} CRITICAL HITS</p>` : ''}
         <p>${last ? 'The Stick God puts down his pencil. You drew the last line.' : BOSSES[Game.bossIndex].title + ' is down.'}</p>`
      : `<h2>KNOCKED OUT</h2>
         <p class="stat">${Math.max(1, Math.ceil(boss.hp / boss.maxHp * 100))}% <small>boss hp left</small></p>
         <p>${LINES[Math.random() * LINES.length | 0]}</p>`
    show('result', `<div class="box ${won ? 'won' : 'lost'}">${body}${Net.role === 'guest' ? '<p>The host picks what comes next.</p>' : ''}<div class="row">
      ${Net.role === 'guest' ? '' : `${won && !last ? '<button type="button" class="btn gold big" data-act="next" data-first>NEXT BOSS</button>' : ''}
      ${btn('retry', 'RETRY', won ? 'blue' : 'gold big')}`}${btn('menu', leaveLabel(), 'grey')}</div></div>`, {
      next: () => start(Game.bossIndex + 1),
      retry: () => start(Game.bossIndex),
      menu: leaveFight,
    })
    lockUntil = performance.now() + 500 // thumbs are still hammering
  },
  pause(on) {
    if (on) {
      if (screen?.dataset.name !== 'pause' && screen?.dataset.name !== 'settings') paused()
    } else close()
  },
  frame(dt) {
    pollPads()
    backdrop?.frame(dt)
    if (huds) updateHud()
  },
}
