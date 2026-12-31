// Shared state, boss list, save file, and moves between menu and fight.
import { newSeed, setSeed, sim } from './sim.js' // first: it replaces Math functions
import { Arena } from './arena.js'

export const COLORS = ['#ffb52e', '#3fa9ff', '#ff4b5c', '#4fe07a']
export const BOSSES = [
  { id: 'brute', title: 'IRONFIST', subtitle: 'He has never lost a fight', color: '#e8483f', music: 'fight1' },
  { id: 'snake', title: 'BASILISK', subtitle: 'One bite is enough', color: '#6bd13c', music: 'fight1' },
  { id: 'spider', title: 'THE WIDOW', subtitle: 'Nothing leaves her web', color: '#a45be0', music: 'fight2' },
  { id: 'yeti', title: 'FROSTBANE', subtitle: 'The mountain belongs to him', color: '#7fd6ff', music: 'fight2' },
  { id: 'golem', title: 'MAGMA TITAN', subtitle: 'Born under the mountain', color: '#ff7a1f', music: 'fight3' },
  { id: 'gunship', title: 'WARHAWK', subtitle: 'You are the target', color: '#8fa3b8', music: 'fight3' },
  { id: 'eye', title: 'THE WATCHER', subtitle: 'It never blinks', color: '#ff3f8e', music: 'fight4' },
  { id: 'god', title: 'STICK GOD', subtitle: 'He made you. He can end you', color: '#f4f1ff', music: 'final' },
]

const none = () => {}
export const Game = {
  /** the running fight or null; world = arena.world */
  arena: null,
  world: null,
  paused: false,
  bossIndex: 0,
  /** One per player. device: "solo" (whatever was used last), "kb", "touch", "pad0".."pad3", "bot" */
  players: [{ device: 'solo', color: COLORS[0] }],
  save: { unlocked: 1, best: {}, sfx: 0.8, music: 0.55, shake: 1 },
  /** online: number of the own fighter, else -1 */
  me: -1,
  quality: 2, // 2 all, 1 smaller picture, 0 also no bloom
  /** replaced by ui/ui.js in the browser */
  ui: { menu: none, fight: none, intro: none, endIntro: none, result: none, pause: none, frame: none },

  load() {
    try { Object.assign(Game.save, JSON.parse(localStorage.getItem('stickboss') || '{}')) } catch { /* private mode or broken save: defaults */ }
  },
  store() {
    try { localStorage.setItem('stickboss', JSON.stringify(Game.save)) } catch { /* private mode */ }
  },
  /** online play gives the seed and the players */
  async startFight(index, { seed = newSeed(), players = Game.players } = {}) {
    const info = BOSSES[index]
    const mod = await import(`../bosses/${info.id}.js`)
    Game.bossIndex = index
    Game.paused = false
    setSeed(seed)
    sim(() => {
      Game.arena = new Arena(info, mod, players)
      Game.arena.begin()
    })
    return Game.arena
  },
  /** Online: called when the host pauses or ends the fight; set by ui.js */
  net: null,
  toMenu() {
    if (Game.net?.role === 'host' && Game.arena) queueMicrotask(() => Game.net.toRoom())
    Game.arena = Game.world = null
    Game.paused = false
    Game.ui.menu()
  },
  pause(on) {
    if (!Game.arena || Game.arena.state === 'won' || Game.arena.state === 'lost') return
    if (Game.paused === on) return
    Game.paused = on
    Game.net?.paused(on)
    Game.ui.pause(on)
  },
  /** Called by the arena. True = new best time. */
  beaten(time) {
    const id = BOSSES[Game.bossIndex].id, s = Game.save
    const record = !(id in s.best) || time < s.best[id]
    if (record) s.best[id] = time
    s.unlocked = Math.max(s.unlocked, Math.min(Game.bossIndex + 2, BOSSES.length))
    Game.store()
    return record
  },
}
