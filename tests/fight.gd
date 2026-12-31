extends Node
## Plays one boss with bots: godot --headless --fixed-fps 120 res://tests/fight.tscn -- boss=brute
## Options: players=2  secs=240 (time limit)  dmg=3 (more damage to the boss)  phase=3 (start there)
##   mortal (bots can die)  shots=<folder> (sheets of 8 pictures, needs --resolution)  every=1.5 (seconds between pictures)
## Prints "FIGHT OK <boss>" when the boss was beaten through all phases.

var opt := {boss = "brute", players = "1", secs = "240", dmg = "1", phase = "1", every = "1.5"}
var arena: Arena
var t := 0.0
var _shot := 0.0
var _pics: Array[Image] = []
var _phases := {}
var _last_hp := 0.0
var _over := false


func _ready() -> void:
	seed(1)
	for a in OS.get_cmdline_user_args():
		var kv := a.split("=")
		opt[kv[0]] = kv[1] if kv.size() > 1 else "1"
	Game.volume_sfx = 0.0
	Game.volume_music = 0.0
	Game.players.clear()
	for i in int(opt.players):
		Game.players.append({device = 99, color = Game.COLORS[i]})
	Game.boss_index = -1
	for i in Game.BOSSES.size():
		if Game.BOSSES[i].id == opt.boss:
			Game.boss_index = i
	assert(Game.boss_index >= 0, "no such boss")
	arena = load("res://core/arena.tscn").instantiate()
	add_child(arena)
	for f in arena.fighters:
		f.input.bot = true
		f.god = not opt.has("mortal")
	_last_hp = arena.boss.hp


func _physics_process(delta: float) -> void:
	t += delta
	if _over:
		return
	var b := arena.boss
	_phases[b.phase] = true
	if b.hp < _last_hp:
		b.hp = maxf(0.0, b.hp - (_last_hp - b.hp) * (float(opt.dmg) - 1.0))
	if arena.state == Arena.FIGHT and b.phase < int(opt.phase) and not b.invulnerable:
		b.hp = b.max_hp * b.phase_at[b.phase - 1]
	_last_hp = b.hp
	if opt.has("shots"):
		_shot -= delta
		if _shot <= 0.0:
			_shot = float(opt.every)
			_picture()
	if arena.state == Arena.WON:
		_end(b.phase == b.phase_at.size() + 1)
	elif arena.state == Arena.LOST:
		print("bots lost, boss hp %d of %d, phase %d" % [b.hp, b.max_hp, b.phase])
		_end(false)
	elif t > float(opt.secs):
		print("time up, boss hp %d of %d, phase %d" % [b.hp, b.max_hp, b.phase])
		_end(false)


func _picture() -> void:
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.convert(Image.FORMAT_RGB8)
	img.resize(800, 450, Image.INTERPOLATE_LANCZOS)
	_pics.append(img)


## Contact sheets of 8 pictures each: <shots>/<boss>_sheet0.png, ...
func _sheets() -> void:
	DirAccess.make_dir_recursive_absolute(opt.shots)
	for s in ceili(_pics.size() / 8.0):
		var sheet := Image.create_empty(1600, 1800, false, Image.FORMAT_RGB8)
		for i in mini(8, _pics.size() - s * 8):
			sheet.blit_rect(_pics[s * 8 + i], Rect2i(0, 0, 800, 450), Vector2i(i % 2 * 800, i / 2 * 450))
		sheet.save_png("%s/%s_sheet%d.png" % [opt.shots, opt.boss, s])


func _end(ok: bool) -> void:
	_over = true
	var lives := 0
	for f in arena.fighters:
		lives += f.lives
	print("%s %s time %.0f s, phases %s, lives left %d" % ["FIGHT OK" if ok else "FIGHT BAD", opt.boss, arena.time, _phases.keys(), lives])
	await get_tree().create_timer(2.0).timeout  # also run the win screen
	if opt.has("shots"):
		_sheets()
	get_tree().quit(0 if ok else 1)
