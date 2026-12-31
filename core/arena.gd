class_name Arena extends Node2D
## Runs one boss fight: level, players, weapon rain, win and lose.

enum { INTRO, FIGHT, WON, LOST }
var state := INTRO
var level: Level
var boss: Boss
var fighters: Array[Fighter] = []
var time := 0.0
var cam := Camera2D.new()
var hud: Hud
var _drop := 1.2


func _ready() -> void:
	var info := Game.BOSSES[Game.boss_index]
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_CANVAS
	e.glow_enabled = true
	e.glow_hdr_threshold = 1.05
	e.glow_intensity = 0.7
	e.glow_bloom = 0.0
	e.glow_blend_mode = Environment.GLOW_BLEND_MODE_ADDITIVE
	env.environment = e
	add_child(env)
	cam.position = Vector2(960, 540)
	add_child(cam)
	level = load("res://bosses/%s/level.gd" % info.id).new()
	add_child(level)
	boss = level.make_boss()
	boss.color = info.color
	boss.max_hp *= 1.0 + 0.6 * (Game.players.size() - 1)
	boss.hp = boss.max_hp
	level.add_child(boss)
	boss._enter()
	boss.died.connect(_win)
	for i in Game.players.size():
		var f := Fighter.new()
		f.index = i
		f.color = Game.players[i].color
		f.input.device = Game.players[i].device
		f.position = level.spawns[i % level.spawns.size()]
		f.died.connect(_on_died)
		level.add_child(f)
		fighters.append(f)
	hud = Hud.new()
	add_child(hud)
	hud.setup(self)
	Sfx.music(info.music)
	hud.show_intro(info)
	await boss._intro()
	hud.end_intro()
	state = FIGHT
	boss.begin()


func _physics_process(delta: float) -> void:
	for f in fighters:
		if not f.dead and f.position.y > 1200.0:
			f.die(Vector2(0, -900))
	if state != FIGHT:
		return
	time += delta
	_drop -= delta
	if _drop <= 0.0:
		_drop = 6.5 / (0.6 + 0.4 * fighters.size())
		if get_tree().get_nodes_in_group("weapon_pickups").size() < 2 + fighters.size():
			WeaponPickup.spawn(Weapons.random_id(), Vector2(randf_range(level.drop_x.x, level.drop_x.y), -60), -1, true)


func _process(delta: float) -> void:
	# Lean a little toward the action; shake on top.
	var mid := Vector2.ZERO
	var n := 0
	for f in fighters:
		if not f.dead:
			mid += f.center()
			n += 1
	var goal := Vector2(960, 540)
	if n > 0:
		goal += (mid / n - goal) * 0.04
	cam.position = cam.position.lerp(goal, 1.0 - exp(-4.0 * delta))
	cam.zoom = Vector2(1.04, 1.04)
	cam.offset = Vector2(randf_range(-1, 1), randf_range(-1, 1)) * Fx.shake_power


func _on_died(f: Fighter) -> void:
	if state == WON:
		return
	if f.lives > 0:
		await get_tree().create_timer(1.4, false).timeout
		if state != LOST:
			f.respawn(_safe_spawn())
		return
	for o in fighters:
		if not o.dead or o.lives > 0:
			return
	state = LOST
	Sfx.play("lose")
	await get_tree().create_timer(1.2, false).timeout
	hud.show_result(false, time, false)


## The spawn point farthest from the boss, with ground below it.
func _safe_spawn() -> Vector2:
	var best := level.spawns[0]
	var far := -1.0
	for s in level.spawns:
		var d := s.distance_to(boss.aim_point())
		if Combat.ray_end(s - Vector2(0, 40), s + Vector2(0, 500), Combat.WORLD | Combat.ONEWAY).y > s.y + 499.0:
			d = 0.0
		if d > far:
			far = d
			best = s
	return best


func _win() -> void:
	if state == LOST:
		return
	state = WON
	for f in fighters:
		f.safe(999.0)
	var record := Game.boss_beaten(time)
	Sfx.play("win")
	await get_tree().create_timer(1.0, false).timeout
	hud.show_result(true, time, record)
