class_name Boss extends CharacterBody2D
## Base of all bosses. Override _attack() (one attack, a coroutine) and the other _virtuals.
## RULE: inside attacks only ever await wait(), tw().finished, or your own functions made of these.
## Then a phase change or death can stop the attack cleanly at any await.

signal phase_changed(phase: int)
signal died

var max_hp := 1000.0  ## for one player; the arena scales it
var hp := 1000.0
var phase := 1
var phase_at: Array[float] = [0.66, 0.33]  ## hp share where phase 2, 3, .. start
var color := Color.RED
var flash := 0.0  ## 1 right after a hit; use it to draw white
var invulnerable := true
var fighting := false
var dead := false
var age := 0.0

var _tweens: Array[Tween] = []
var _last_target := Vector2(960, 700)
var _hurt_sound := 0.0


func _init() -> void:
	collision_layer = Combat.ENEMIES
	collision_mask = Combat.WORLD
	add_to_group("enemies")
	z_index = 3


## Place the boss for its entrance (off screen or posing). Runs once before the fight.
func _enter() -> void:
	pass


## The entrance move, up to about 2 s. The boss name is on the screen meanwhile.
func _intro() -> void:
	await wait(1.0)


## One attack, then return. Called again and again. Look at `phase`.
func _attack() -> void:
	await wait(1.0)


## An attack was cut off: put limbs, beams and warnings back to normal.
func _interrupt() -> void:
	pass


## Show between phases; the boss can't be hurt meanwhile.
func _phase_in(_new_phase: int) -> void:
	Sfx.play("boss_roar")
	Fx.shake(20)
	Fx.ring(aim_point(), 500, Color(color.r * 2, color.g * 2, color.b * 2), 0.6)
	await wait(1.0)


## Death show. The arena waits for it, then shows the win. Hide or free your parts here.
func _death() -> void:
	for i in 7:
		Combat.explode(aim_point() + Vector2(randf_range(-90, 90), randf_range(-90, 90)), 80, 0, "player")
		await wait(0.16)
	Combat.explode(aim_point(), 240, 0, "player")
	hide()


## Where players' bots and homing shots aim.
func aim_point() -> Vector2:
	return global_position


func begin() -> void:
	fighting = true
	invulnerable = false
	_loop()


func _loop() -> void:
	while true:
		await _attack()
		await wait(0.05)


## Pause inside an attack. Stops for good when the attack is cut off.
func wait(seconds: float) -> void:
	var t := tw()
	t.tween_interval(maxf(seconds, 0.001))
	await t.finished


## A tween that is cut off with the attack. Use it for every boss move.
func tw() -> Tween:
	var t := create_tween().set_process_mode(Tween.TWEEN_PROCESS_PHYSICS)
	_tweens = _tweens.filter(func(x: Tween) -> bool: return x.is_valid())
	_tweens.append(t)
	return t


## A living player's chest, or the last place one was seen. Never null.
func target_pos(nearest := false) -> Vector2:
	var p := target(nearest)
	if p:
		_last_target = p.center()
	return _last_target


## A living player or null.
func target(nearest := false) -> Fighter:
	var all := Combat.players()
	if all.is_empty():
		return null
	if not nearest:
		return all.pick_random()
	var best := all[0]
	for p in all:
		if p.global_position.distance_squared_to(global_position) < best.global_position.distance_squared_to(global_position):
			best = p
	return best


## Collision/hurt area as a child of `parent` (default: the boss).
func add_hurtbox(shape: Shape2D, at := Vector2.ZERO, contact := 0.0, mult := 1.0, parent: Node = null) -> HurtBox:
	var h := HurtBox.new(shape, self)
	h.position = at
	h.contact = contact
	h.mult = mult
	(parent if parent else self).add_child(h)
	return h


func take_hit(dmg: float, _knock: Vector2, _from: Vector2) -> bool:
	if dead or hp <= 0.0:
		return false
	if invulnerable:
		return false
	hp = maxf(0.0, hp - dmg)
	flash = 1.0
	if _hurt_sound <= 0.0:
		_hurt_sound = 0.09
		Sfx.play("boss_hurt", 0.7)
	return true


## Call super(delta) if you override this.
func _physics_process(delta: float) -> void:
	age += delta
	flash = move_toward(flash, 0.0, delta * 8.0)
	_hurt_sound -= delta
	if not fighting or dead or invulnerable:
		return
	# Done here, never inside take_hit: an attack may be running further up the call stack.
	if hp <= 0.0:
		dead = true
		_cut()
		_finish()
	elif phase <= phase_at.size() and hp <= max_hp * phase_at[phase - 1]:
		hp = max_hp * phase_at[phase - 1]
		phase += 1
		_cut()
		_next_phase()


func _cut() -> void:
	invulnerable = true
	for t in _tweens:
		t.kill()
	_tweens.clear()
	_interrupt()
	for p in get_tree().get_nodes_in_group("projectiles"):
		if p.team == "enemy":
			p.queue_free()


func _next_phase() -> void:
	phase_changed.emit(phase)
	Fx.hitstop(0.1)
	await _phase_in(phase)
	invulnerable = false
	_loop()


func _finish() -> void:
	Fx.hitstop(0.18)
	Fx.slowmo(1.2, 0.35)
	Sfx.play("boss_die")
	remove_from_group("enemies")
	for m in get_tree().get_nodes_in_group("enemies"):
		if m is Minion:
			m.kill()
	await _death()
	died.emit()
