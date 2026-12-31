class_name PlayerInput
## Reads one player's device. device -1 = keyboard + mouse, 0.. = gamepad. bot = plays by itself (tests).

var device := -1
var bot := false

var move := 0.0
var aim := Vector2.RIGHT
var down := false
var jump := false
var jump_pressed := false
var attack := false
var attack_pressed := false
var block := false
var throw_pressed := false

var _throw_was := false
var _think := 0.0
var _strafe := 1.0


func poll(f: Fighter, delta: float) -> void:
	var was_jump := jump
	var was_attack := attack
	var throwing := false
	if bot:
		_bot(f, delta)
	elif device < 0:
		move = float(Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT)) \
			- float(Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT))
		down = Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN)
		jump = Input.is_physical_key_pressed(KEY_SPACE) or Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP)
		attack = Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)
		block = Input.is_mouse_button_pressed(MOUSE_BUTTON_RIGHT) or Input.is_physical_key_pressed(KEY_SHIFT)
		throwing = Input.is_physical_key_pressed(KEY_F) or Input.is_physical_key_pressed(KEY_Q)
		var v := f.get_global_mouse_position() - f.center()
		if v.length() > 4.0:
			aim = v.normalized()
	else:
		var s := Vector2(Input.get_joy_axis(device, JOY_AXIS_LEFT_X), Input.get_joy_axis(device, JOY_AXIS_LEFT_Y))
		var r := Vector2(Input.get_joy_axis(device, JOY_AXIS_RIGHT_X), Input.get_joy_axis(device, JOY_AXIS_RIGHT_Y))
		move = signf(s.x) if absf(s.x) > 0.35 else 0.0
		down = s.y > 0.6
		if Input.is_joy_button_pressed(device, JOY_BUTTON_DPAD_LEFT): move = -1.0
		if Input.is_joy_button_pressed(device, JOY_BUTTON_DPAD_RIGHT): move = 1.0
		if Input.is_joy_button_pressed(device, JOY_BUTTON_DPAD_DOWN): down = true
		jump = Input.is_joy_button_pressed(device, JOY_BUTTON_A) or Input.is_joy_button_pressed(device, JOY_BUTTON_LEFT_SHOULDER)
		attack = Input.is_joy_button_pressed(device, JOY_BUTTON_X) or Input.get_joy_axis(device, JOY_AXIS_TRIGGER_RIGHT) > 0.4 \
			or Input.is_joy_button_pressed(device, JOY_BUTTON_RIGHT_SHOULDER)
		block = Input.is_joy_button_pressed(device, JOY_BUTTON_B) or Input.get_joy_axis(device, JOY_AXIS_TRIGGER_LEFT) > 0.4
		throwing = Input.is_joy_button_pressed(device, JOY_BUTTON_Y)
		if r.length() > 0.35:
			aim = r.normalized()
		elif s.length() > 0.35:
			aim = s.normalized()
	jump_pressed = jump and not was_jump
	attack_pressed = attack and not was_attack
	throw_pressed = throwing and not _throw_was
	_throw_was = throwing


## Simple but decent player, used by the automatic fight test.
func _bot(f: Fighter, delta: float) -> void:
	var c := f.center()
	var foe: Node2D = null
	for e in f.get_tree().get_nodes_in_group("enemies"):
		if e is Node2D and (foe == null or c.distance_squared_to(e.global_position) < c.distance_squared_to(foe.global_position)):
			foe = e
	if foe == null:
		move = 0.0
		attack = false
		return
	_think -= delta
	if _think <= 0.0:
		_think = randf_range(0.25, 0.7)
		_strafe = -1.0 if randf() < 0.5 else 1.0
		jump = randf() < 0.55
	var spot: Vector2 = foe.aim_point() if foe.has_method("aim_point") else foe.global_position
	aim = (spot - c).normalized()
	var melee: bool = f.weapon == "" or Weapons.DATA[f.weapon].kind == "melee"
	var goal := spot.x + (0.0 if melee else signf(c.x - spot.x) * 420.0)
	if f.weapon == "":
		for w in f.get_tree().get_nodes_in_group("weapon_pickups"):
			if absf(w.global_position.x - c.x) < 700.0:
				goal = w.global_position.x
				break
	var gap := goal - c.x
	move = signf(gap) if absf(gap) > 50.0 else _strafe * 0.8
	# Never walk off an edge.
	if f.is_on_floor():
		var ahead := f.global_position + Vector2(signf(move) * 60.0, -20)
		if Combat.ray_end(ahead, ahead + Vector2(0, 500), Combat.WORLD | Combat.ONEWAY).y >= ahead.y + 499.0:
			move = -move
	attack = (not melee or c.distance_to(spot) < 260.0) and fmod(f.age, 0.3) < 0.2
	block = false
	for p in f.get_tree().get_nodes_in_group("projectiles"):
		if p.team == "enemy" and p.global_position.distance_to(c) < 170.0:
			aim = (p.global_position - c).normalized()
			block = true
			break
