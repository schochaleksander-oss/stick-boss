// Online play for 2-4 friends, each on an own device. One hosts and is the clock: 40 times a second it sends
// everybody's buttons; every device runs the same fight from them (see sim.js). Links are made by the free PeerJS service.
import { Game, COLORS } from './game.js'
import { Devices, Input } from './input.js'
import { Fx } from './fx.js'
import { checksum, newSeed } from './sim.js'

const VERSION = 3 // count up when the fight code changes: old and new pages must not meet
const STEP = 1 / 120, SUB = 3, PREFIX = 'stick-boss-game-', GONE = 128, PRESSES = 8 | 16 | 32 | 64

let library
const loadPeer = () => library ||= new Promise((ok, bad) => {
  const s = document.createElement('script')
  s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href
  s.onload = () => ok(globalThis.Peer)
  s.onerror = () => { library = null; bad(new Error('Could not load. Are you online?')) }
  document.head.append(s)
})
const valid = b => Array.isArray(b) && b.length === 2 && b.every(Number.isInteger) && b[0] >= 0 && b[0] < 128 && b[1] >= 0 && b[1] < 1024

export const Net = {
  role: null,      // null, 'host', 'guest'
  code: '',
  count: 1,        // people in the room
  you: 0,          // own seat in the room
  waiting: false,  // guest: nothing comes from the host
  /** set by the UI */
  onRoom() {},
  onGone(why) {},
  onToast(text) {},
  bot: false,      // tests
  _peer: null, _host: null, _guests: [], _queue: [], _acc: 0, _sub: 0, _tick: 0, _hold: true, _quiet: 0, _loading: false, _sampler: null, _sent: '', _sendIn: 0, _try: 0,

  async host() {
    this.leave()
    const mine = ++this._try, Peer = await loadPeer()
    for (let i = 0; i < 5; i++) {
      const code = String(1000 + Math.random() * 9000 | 0)
      try {
        const peer = await this._open(new Peer(PREFIX + code))
        if (mine !== this._try) return peer.destroy()
        this._peer = peer
        this.code = code
        break
      } catch (e) { if (e.type !== 'unavailable-id') throw e }
    }
    if (!this._peer) throw new Error('No free room. Try again.')
    this.role = 'host'
    this.you = 0
    this._peer.on('connection', c => this._joined(c))
    this._room()
  },
  async join(code) {
    this.leave()
    const mine = ++this._try, Peer = await loadPeer(), peer = await this._open(new Peer())
    if (mine !== this._try) return peer.destroy()
    this._peer = peer
    const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'json', metadata: VERSION })
    try {
      await new Promise((ok, bad) => {
        const t = setTimeout(() => bad(new Error('No answer. Try the same Wi-Fi.')), 15000), end = fn => v => { clearTimeout(t); fn(v) }
        peer.on('error', end(e => bad(e.type === 'peer-unavailable' ? new Error('No room with code ' + code + '.') : e)))
        c.on('close', end(() => bad(new Error('The link broke.'))))
        c.on('data', m => {
          if (m.t === 'no') end(bad)(new Error(m.why))
          if (m.t === 'room') end(ok)()
          if (mine === this._try) this._fromHost(m)
        })
      })
    } catch (e) { if (mine === this._try) this.leave(); throw e }
    if (mine !== this._try) return
    c.on('close', () => { if (this._host === c) this._lost('The host left.') })
    this._host = c
    this.role = 'guest'
    this.code = code
    this.onRoom()
  },
  _open(peer) {
    return new Promise((ok, bad) => {
      const t = setTimeout(() => { peer.destroy(); bad(new Error('No answer from the room service.')) }, 12000)
      peer.on('open', () => { clearTimeout(t); ok(peer) })
      peer.on('error', e => { clearTimeout(t); if (!peer.open) { peer.destroy(); bad(e) } })
      peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect() }, 2000) })
    })
  },
  leave() {
    this._try++
    if (this.role) for (const c of [this._host, ...this._guests.map(g => g.conn)]) if (c?.open) c.send({ t: 'bye' })
    const p = this._peer
    if (p) setTimeout(() => p.destroy(), 200) // lets the goodbye out
    Object.assign(this, { role: null, code: '', count: 1, you: 0, waiting: false, _peer: null, _host: null, _guests: [], _queue: [], _loading: false })
    Game.me = -1
  },
  _lost(why) { this.leave(); this.onGone(why) },

  // ---- host ----
  _joined(conn) {
    conn.on('open', () => {
      const no = conn.metadata !== VERSION ? 'Old page. Both reload the page.' : this._guests.length >= 3 ? 'The room is full.' : this.role !== 'host' ? 'The room is closed.' : ''
      if (no) { conn.send({ t: 'no', why: no }); setTimeout(() => conn.close(), 500); return }
      const g = { conn, now: [1, 0], press: 0, player: -1 }
      this._guests.push(g)
      const out = () => {
        if (!this._guests.includes(g)) return
        this._guests = this._guests.filter(o => o !== g)
        if (Game.arena && g.player >= 0) this._out.add(g.player)
        this._room()
        this.onToast('A friend left.')
      }
      conn.on('data', m => {
        if (m?.t === 'bye') out()
        else if (m?.t === 'desync') { if (Game.arena && m.fight === this._fight) { this.onToast('Out of step. New try!'); this.start(Game.bossIndex) } }
        else if (valid(m)) { g.press |= m[0] & PRESSES; g.now = m }
      })
      conn.on('close', out)
      conn.on('error', out)
      this._room()
    })
  },
  _room() {
    this.count = 1 + this._guests.length
    this._guests.forEach((g, i) => g.conn.send({ t: 'room', count: this.count, you: i + 1, fight: !!Game.arena }))
    this.onRoom()
  },
  _all(m) { for (const g of this._guests) if (g.player >= 0 && g.conn.open) g.conn.send(m) },
  _out: new Set(), _fight: 0,
  async start(boss) {
    const seed = newSeed(), n = 1 + this._guests.length
    this._fight++
    this._out.clear()
    this._guests.forEach((g, i) => { g.player = i + 1; g.press = 0; g.now = [1, 0]; g.conn.send({ t: 'start', boss, seed, n, me: i + 1, fight: this._fight }) })
    await this._begin(boss, seed, n, 0)
  },
  /** Host paused or went back to the room. */
  paused(on) { if (this.role === 'host') this._all({ t: 'pause', on }) },
  toRoom() { if (this.role === 'host') { this._all({ t: 'end' }); this._room() } },

  // ---- guest ----
  _fromHost(m) {
    this._quiet = 0
    if (Array.isArray(m)) this._queue.push(m)
    else if (m.t === 'room') { this.count = m.count; this.you = m.you; if (this.role) this.onRoom(m.fight) }
    else if (m.t === 'start') {
      this._queue = []
      this._fight = m.fight
      this._begin(m.boss, m.seed, m.n, m.me).catch(() => this._lost('Could not load the fight.'))
    } else if (m.t === 'pause') this.onToast(m.on ? 'The host paused.' : '', m.on)
    else if (m.t === 'end') { this._queue = []; Game.toMenu() }
    else if (m.t === 'bye') this._lost('The host left.')
  },

  // ---- both ----
  async _begin(boss, seed, n, me) {
    this._loading = true
    const f = this._fight
    Object.assign(this, { _acc: 0, _sub: 0, _tick: 0, _hold: true, _sent: '', _sampler: new Input(this.bot ? 'bot' : 'solo') })
    Game.me = me
    await Game.startFight(boss, { seed, players: COLORS.slice(0, n).map(color => ({ color, device: 'net' })) })
    if (f === this._fight) this._loading = false
  },
  _sample(arena) {
    const f = arena.fighters[Game.me], s = this._sampler
    if (Game.paused || !f) return [1, 0]
    s.poll(f, 1 / 40)
    return s.pack()
  },
  /** Runs the fight for one frame of `real` seconds. */
  advance(arena, real) {
    if (this._loading) return
    const guest = this.role === 'guest', q = this._queue
    if (guest) {
      this._quiet += real
      this.waiting = this._quiet > 1.5 && arena.state !== 'won' && arena.state !== 'lost'
      if ((this._sendIn -= real) <= 0) {
        this._sendIn = SUB * STEP
        const b = this._sample(arena), s = b.join()
        if (s !== this._sent && this._host?.open) { this._host.send(b); this._sent = s }
      }
      if (this._hold && q.length < 2) return // a little stock against bumpy Wi-Fi
      this._hold = false
    }
    this._acc += real * Fx.timeScale(real) * (guest && q.length > 4 ? 1.25 : 1)
    if (guest && q.length > 24) this._acc += 40 * SUB * STEP // was away: catch up
    while (this._acc >= STEP) {
      if (this._sub === 0) {
        if (guest && !q.length) { this._acc = 0; this._hold = true; return }
        if (!this._frame(arena, guest ? q.shift() : this._collect(arena))) return
      }
      this._sub = (this._sub + 1) % SUB
      this._acc -= STEP
      arena.step(STEP)
    }
  },
  /** Host: everybody's buttons for the next 3 steps. */
  _collect(arena) {
    const m = arena.fighters.map(() => [1, 0])
    m[0] = this._sample(arena)
    for (const g of this._guests) if (g.player >= 0) { m[g.player] = [g.now[0] | g.press, g.now[1]]; g.press = 0 }
    for (const i of this._out) m[i] = [GONE | 1, 0]
    if (this._tick % 40 === 0) m.push(checksum(arena))
    this._all(m)
    return m
  },
  _frame(arena, m) {
    const sum = m[arena.fighters.length]
    this._tick++
    if (this.role === 'guest' && sum !== undefined && sum !== checksum(arena)) {
      this._host.send({ t: 'desync', fight: this._fight })
      this._loading = true // stands still until the host starts again
      return false
    }
    arena.fighters.forEach((f, i) => {
      if (m[i][0] & GONE) { if (!f.dead && f.lives > 0) { f.lives = 1; arena.kick(f) } } else f.input.unpack(m[i])
    })
    return true
  },
}
