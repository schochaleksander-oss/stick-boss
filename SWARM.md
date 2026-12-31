# Stick Boss (web)

User's request: a game inspired by Stick Fight: The Game (wobbly stick men, weapons fall from the sky), but only boss levels, high quality, many agents. "it should be a game on website like html ... so i can play on phone". Everything may be reworked.

Goal: plain HTML + JS canvas in `web/`, no framework, no build, no files loaded but our own. Runs well on a phone, sideways, by touch.
The Godot files (`core/ ui/ bosses/ tests/` in the root) are an old blueprint. Do not read or change them. Work only in `web/`.

## Check list
- Phone browser: touch sticks and buttons, sideways. Also keyboard + mouse, and pads. 1-4 players on one couch
- Menu, boss pick, win, lose, retry
- Wobbly stick man: run, jump, wall jump, punch, block, throw
- Many weapons fall from the sky
- 8 bosses, each with its own arena and phases
- Sound and music
- All 8 fights run start to end without script errors

## Look
Flat shapes, dark edge `#0c0c14` 3-5 px around characters and weapons, strong silhouettes, one light mood per arena, soft additive light (`glow`) on all that shines. Scenery is calm and low in contrast; players and danger stand out. See `shots/web/brute.png` (picture) and `web/js/bosses/brute.js` (model code: copy its style and quality).
Every attack has a clear warning of 0.35 s or more (pose, `Fx.warnCircle/warnLine`, sound "warn" or "charge") and a fair way to dodge, block or parry.
Phones are weak: no `shadowBlur`, no `filter`, no gradients made per frame, no big canvases. `glow()` is a cached picture and cheap. Not more than about 60 glows per frame.

## Rules of the engine (read the file for details; names are final)
World 1920x1080, y down, seconds, 120 steps/s. Colours for helpers are always "#rrggbb". No `setTimeout`, no `async` in game code: it must run headless and pause.
- `core/util.js`: P rnd pick clamp lerp dist norm polar angleTo wrap toward lerpP ease alpha mix darker lighter glow circle poly line box TAU
- `core/game.js`: `Game` (arena, world, players, save, paused, quality, startFight(i), toMenu(), pause(on), store()), `BOSSES`, `COLORS`
- `core/world.js`: `Game.world`: solids crates fighters enemies shots pickups, later(s, fn), players(), move(body, dt), ray(ax,ay,bx,by,oneway), rayEnd(...), groundY(x, y)
- `core/combat.js`: `Combat.hitCircle(x,y,r,dmg,knock,team,from)`, `hitLine(ax,ay,bx,by,width,dmg,knock,team)`, `explode(x,y,r,dmg,team,color)`. team "player" or "enemy" = who attacks
- `core/shot.js`: `Shot.spawn(x,y,vx,vy,{fields})`; `core/minion.js`: `new Minion(x,y,{fields}).add()`; `core/fx.js`: `Fx.*`; `core/pickup.js`: `Pickup.spawn(id,x,y,ammo,chute)`
- `core/boss.js`: base class. Attacks are generators: `yield 0.4` waits, `yield* this.move(x,y,s,ease)`, `yield* this.over(s, t => ..)`, `this.also(gen)` runs beside. In loops, always yield. `update(dt)` runs every step.
- `core/level.js`: base class. `core/rig.js`: stick figure. `core/fighter.js`: player: center(), takeHit(dmg,kx,ky,fromX,fromY), slow(s), stun(s), burn(s), hp 0..100, lives, guard 0..1, weapon, ammo, vx, vy, floor
- A player: 92 px tall, runs 440 px/s, jumps 200 px high and about 350 px far; a wall jump goes higher. Ledges at most 190 px apart in height. Player hits: small 8-12, normal 14-22, heavy 24-32.
- Player damage is about 35 per second when hitting. A boss for one player has maxHp 1800-2800.

## Sound names (`Sfx.play(name, volume = 1, pitch = 1)`, `Sfx.music(track)`)
jump land swing punch hit slash hurt ko block parry pickup throw empty teleport explosion crumble slam whoosh warn charge boss_roar boss_hurt boss_die tink win lose
shoot_pistol shoot_shotgun shoot_smg shoot_rifle shoot_sniper shoot_rocket shoot_grenade shoot_laser shoot_flame shoot_ice shoot_bow shoot_saw zap boing
splash hiss roar_big freeze rumble engine missile laser_beam laser_charge bell thunder pop bite web step
ui_move ui_ok ui_back crit
Music: menu fight1 fight2 fight3 fight4 final
Use only these. `pitch` and `volume` make variants.

## Tasks (one owner per file)
| Task | Files | Model | Status |
|---|---|---|---|
| base | web/js/main.js, web/js/core/*, web/index.html, web/tests/*, bosses/brute.js | lead | done |
| weapons | web/js/weapons.js, web/tests/weapons.mjs | sonnet | done |
| ui | web/js/ui/*, web/css/ui.css | sonnet | done |
| audio | web/js/audio.js, web/tests/audio.html | sonnet | done |
| bosses A | web/js/bosses/snake.js, spider.js | sonnet | done |
| bosses B | web/js/bosses/yeti.js, golem.js | sonnet | done |
| bosses C | web/js/bosses/gunship.js, eye.js | sonnet | done |
| boss D | web/js/bosses/god.js | sonnet | done |

If the engine lacks something or has a bug: do not change files of others. Work around it, and say it in your reply.

## Commands (from the project folder; Node 26, Chrome)
- Bot fights without a browser, seconds: `node web/tests/fight.mjs brute` (more names = side by side; options players=2 secs=300 mortal phase=3 dmg=2 seed=5). Must print `FIGHT OK`.
- Real browser picture + page errors: `node web/tests/shot.mjs shots/web/NAME.png "?boss=brute&bot&fixed" at=2,5,9,14 size=844x390 touch scale=2` . Must print `PAGE OK`. Then open the png with Read and look hard. `js="..."` runs code in the page first, e.g. to skip to phase 3: `js="const b = StickBoss.Game.arena.boss; b.hp = b.maxHp * 0.34"`.
Use your own picture names. Not more than one shot.mjs at a time per worker. Delete nothing of others.
- Same fight on every device (online play): `node web/tests/sync.mjs`. Must print `SYNC OK` for each boss. Raise VERSION in `web/js/core/net.js` when fight code changes.
- Two real browsers in one online room: `node web/tests/net.mjs out=shots/web/net.png` (`base=https://.../` tests the published page). Must print `NET OK`.
- Double jump and shield: `node web/tests/moves.mjs`. Must print `MOVES OK`.
