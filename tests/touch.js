// Run in the page by shot.mjs: presses the touch controls and reports what the player did.
(async () => {
  const { Game, Devices } = StickBoss, cv = document.getElementById('game'), wait = s => new Promise(r => setTimeout(r, s * 1000))
  const turned = innerHeight > innerWidth, f = Game.arena.fighters[0]
  while (Game.arena.state !== 'fight') await wait(0.1)
  f.god = true
  // screen point (sideways) -> page point
  const page = (x, y) => turned ? [innerWidth - y, x] : [x, y]
  const fire = (type, id, x, y) => { const [cx, cy] = page(x, y); cv.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: cx, clientY: cy, bubbles: true, cancelable: true, isPrimary: id === 1 })) }
  cv.setPointerCapture = () => {}
  const { w, h } = Devices.screen, out = { screen: [w, h] }
  const x0 = f.x
  fire('pointerdown', 1, w * 0.15, h * 0.75); fire('pointermove', 1, w * 0.15 + 60, h * 0.75)
  await wait(0.4); out.ranRight = Math.round(f.x - x0)
  fire('pointermove', 1, w * 0.15 - 60, h * 0.75)
  const x1 = f.x
  await wait(0.5); out.ranLeft = Math.round(f.x - x1)
  fire('pointerup', 1, w * 0.15 - 60, h * 0.75)
  await wait(0.5)
  const y0 = f.y, b = Devices.layout()
  out.layout = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, [Math.round(v.x), Math.round(v.y), Math.round(v.r)]]))
  if (b.jump) { fire('pointerdown', 2, b.jump.x, b.jump.y); let top = f.y; for (let i = 0; i < 15; i++) { await wait(0.03); top = Math.min(top, f.y) } out.jumped = Math.round(y0 - top); fire('pointerup', 2, b.jump.x, b.jump.y) }
  await wait(0.5)
  if (b.block) { fire('pointerdown', 3, b.block.x, b.block.y); await wait(0.15); out.blocks = f.rig.blocking; fire('pointerup', 3, b.block.x, b.block.y); await wait(0.2); out.blockEnds = !f.rig.blocking }
  const near = setInterval(() => { f.x = Game.arena.boss.x - 90; f.y = Math.min(f.y, Game.arena.boss.y) }, 16) // the boss walks and jumps: stay beside
  const hp = Game.arena.boss.hp
  fire('pointerdown', 4, w * 0.85, h * 0.75); fire('pointermove', 4, w * 0.85 + 50, h * 0.75)
  await wait(1.5); clearInterval(near); out.punchDmg = Math.round(hp - Game.arena.boss.hp)
  fire('pointerup', 4, w * 0.85, h * 0.75)
  return out
})()
