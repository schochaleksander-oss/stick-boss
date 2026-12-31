class_name StickRig extends Node2D
## Draws a wobbly stick figure. Joints chase a pose on springs, so everything lags and swings.
## The parent's position is the point between the feet. Used by players and stick-man bosses.
## Set the fields each frame, then call tick(delta).

var k := 1.0  ## size, 1 = 92 px tall
var color := Color.WHITE
var width := 9.0
var vel := Vector2.ZERO
var grounded := true
var aim := Vector2.RIGHT
var blocking := false
var crouch := 0.0  ## 0..1
var wall := 0  ## -1 / 1 while sliding on a wall
var weapon := ""  ## id from Weapons, drawn in the front hand
var flash := 0.0  ## 1 = white, fades by itself
var alpha := 1.0
var stiffness := 700.0  ## lower = looser
var damping := 26.0
var hand_goal := []  ## optional [Vector2 or null, Vector2 or null]: hand targets relative to the feet, for boss attacks
var extra := Callable()  ## func(rig: StickRig): draw more on top (eyes, crown). Use rig.draw_*, global coordinates.

enum { HIP, NECK, HEAD, HAND_F, HAND_B, FOOT_F, FOOT_B }
var pos: Array[Vector2] = []  ## joint positions, global
var _vel: Array[Vector2] = []
var _last := Vector2.INF
var _phase := 0.0
var _time := randf() * 10.0
var _punch := [0.0, 0.0]  ## time left per hand
var _punch_dir := Vector2.RIGHT
var _arm := 0
var _swing := 0.0
var _swing_len := 0.2
var _kick := 0.0


func _init() -> void:
	top_level = true
	pos.resize(7)
	_vel.resize(7)
	z_index = 5


func face() -> float:
	return -1.0 if aim.x < 0.0 else 1.0


func punch(dir: Vector2, time := 0.13) -> void:
	_punch_dir = dir
	_punch[_arm] = time
	_arm = 1 - _arm


func swing(time := 0.2) -> void:
	_swing = time
	_swing_len = time


func recoil(amount: float) -> void:
	_kick = minf(_kick + amount, 1.5)
	push(-aim * amount * 260.0)


## Shoves the whole upper body.
func push(impulse: Vector2) -> void:
	_vel[HEAD] += impulse * 1.3
	_vel[NECK] += impulse
	_vel[HAND_F] += impulse * 0.7
	_vel[HAND_B] += impulse * 0.7
	_vel[HIP] += impulse * 0.4


func weapon_angle() -> float:
	var a := aim.angle()
	if _swing > 0.0:
		var t := 1.0 - _swing / _swing_len
		a += face() * lerpf(-2.0, 1.3, 1.0 - pow(1.0 - t, 2.0))
	elif weapon != "" and Weapons.DATA[weapon].kind == "melee":
		a -= face() * 0.7
	return a - face() * _kick * 0.25


func tick(delta: float) -> void:
	var feet: Vector2 = get_parent().global_position
	_time += delta
	var goal := _pose(feet, delta)
	if _last == Vector2.INF or _last.distance_to(feet) > 250.0 * k:
		for i in 7:
			pos[i] = goal[i]
			_vel[i] = Vector2.ZERO
	else:
		var moved := (feet - _last) * 0.82
		for i in 7:
			var stiff := stiffness * (2.4 if i >= FOOT_F else 1.0)
			var damp := damping * (1.6 if i >= FOOT_F else 1.0)
			if (i == HAND_F and (_punch[0] > 0.0 or _swing > 0.0)) or (i == HAND_B and _punch[1] > 0.0):
				stiff *= 6.0
				damp *= 2.2
			_vel[i] += ((goal[i] - pos[i]) * stiff - _vel[i] * damp) * delta
			pos[i] += _vel[i] * delta + moved
		# Head stays near the neck however hard it is hit.
		pos[NECK] = pos[HIP] + (pos[NECK] - pos[HIP]).limit_length(42.0 * k)
		pos[HEAD] = pos[NECK] + (pos[HEAD] - pos[NECK]).limit_length(20.0 * k)
	_last = feet
	_punch[0] = maxf(0.0, _punch[0] - delta)
	_punch[1] = maxf(0.0, _punch[1] - delta)
	_swing = maxf(0.0, _swing - delta)
	_kick = move_toward(_kick, 0.0, delta * 6.0)
	flash = move_toward(flash, 0.0, delta * 7.0)
	queue_redraw()


func _pose(feet: Vector2, delta: float) -> Array[Vector2]:
	var f := face()
	var run := clampf(absf(vel.x) / (430.0 * maxf(k, 0.4)), 0.0, 1.0)
	var dir := signf(vel.x)
	_phase += delta * absf(vel.x) / (15.0 * k)
	var hip := Vector2(-f * 1.0, -38.0 + crouch * 14.0)
	var neck := Vector2(run * dir * 9.0, -69.0 + crouch * 20.0)
	var foot_a: Vector2
	var foot_b: Vector2
	if grounded:
		var a := Vector2(cos(_phase) * 24.0 * dir, -maxf(0.0, -sin(_phase)) * 17.0)
		var b := Vector2(cos(_phase + PI) * 24.0 * dir, -maxf(0.0, -sin(_phase + PI)) * 17.0)
		foot_a = Vector2(10, 0).lerp(a, minf(run * 3.0, 1.0))
		foot_b = Vector2(-10, 0).lerp(b, minf(run * 3.0, 1.0))
		hip.y += absf(sin(_phase)) * 4.0 * run + sin(_time * 2.6) * 1.2 * (1.0 - run)
		neck.y += absf(sin(_phase)) * 3.0 * run + sin(_time * 2.6 - 0.6) * 1.8 * (1.0 - run)
	elif wall != 0:
		foot_a = Vector2(wall * 13.0, -4)
		foot_b = Vector2(wall * 13.0, -22)
		neck.x = -wall * 8.0
	else:
		var up := clampf(-vel.y / 800.0, -1.0, 1.0)
		foot_a = Vector2(f * 12.0, -16.0 - up * 6.0)
		foot_b = Vector2(-f * 14.0, -2.0 + up * 6.0)
		neck.x += clampf(vel.x * 0.012, -9, 9)
	var head := neck + Vector2(f * 2.0, -13.0)
	var chest := neck + Vector2(0, 7)
	var hand_f := chest + aim * 21.0 + Vector2(f * 3.0, 6.0 + sin(_time * 2.6) * 1.5)
	var hand_b := chest + aim * 15.0 + Vector2(-f * 5.0, 9.0 - sin(_time * 2.6) * 1.5)
	if weapon == "" and not blocking:
		var arm_swing := cos(_phase) * 13.0 * run * dir if grounded else 0.0
		hand_f.x -= arm_swing
		hand_b.x += arm_swing
	elif weapon != "":
		var wa := Vector2.from_angle(weapon_angle())
		hand_f = chest + wa * (24.0 - _kick * 12.0)
		hand_b = chest + wa * 13.0 + Vector2(0, 5)
		if Weapons.DATA[weapon].get("two", false):
			hand_b = chest + wa * (38.0 - _kick * 12.0) + Vector2(0, 3)
	if blocking:
		var side := aim.orthogonal() * 9.0
		hand_f = chest + aim * 21.0 + side
		hand_b = chest + aim * 21.0 - side
	if _punch[0] > 0.0:
		hand_f = chest + _punch_dir * 46.0
	if _punch[1] > 0.0:
		hand_b = chest + _punch_dir * 46.0
	var out: Array[Vector2] = [hip, neck, head, hand_f, hand_b, foot_a, foot_b]
	for i in 7:
		out[i] = feet + out[i] * k
	if hand_goal.size() == 2:
		if hand_goal[0] != null: out[HAND_F] = feet + hand_goal[0]
		if hand_goal[1] != null: out[HAND_B] = feet + hand_goal[1]
	return out


## Bend point of an arm or leg.
func _joint(a: Vector2, b: Vector2, length: float, side: float) -> Vector2:
	var d := b - a
	var h := sqrt(maxf(0.0, length * length - d.length_squared() * 0.25))
	return (a + b) * 0.5 + d.orthogonal().normalized() * h * side


## [point, point, ...] chains of the body, for drawing and for the ragdoll.
func limbs() -> Array[PackedVector2Array]:
	var f := face()
	var sh := pos[NECK].lerp(pos[HIP], 0.18)
	return [
		PackedVector2Array([sh, _joint(sh, pos[HAND_B], 19.0 * k, -f), pos[HAND_B]]),
		PackedVector2Array([pos[HIP], _joint(pos[HIP], pos[FOOT_B], 21.0 * k, f), pos[FOOT_B]]),
		PackedVector2Array([pos[HIP], pos[NECK], pos[HEAD]]),
		PackedVector2Array([pos[HIP], _joint(pos[HIP], pos[FOOT_F], 21.0 * k, f), pos[FOOT_F]]),
		PackedVector2Array([sh, _joint(sh, pos[HAND_F], 19.0 * k, -f), pos[HAND_F]]),
	]


func _draw() -> void:
	if _last == Vector2.INF or alpha <= 0.0:
		return
	var c := color.lerp(Color(2.2, 2.2, 2.2), flash)
	c.a = alpha
	draw_body(self, limbs(), pos[HEAD], 13.0 * k, width * k, c)
	if weapon != "":
		Weapons.draw(self, weapon, pos[HAND_F], weapon_angle(), alpha, k)
		draw_circle(pos[HAND_F], width * 0.62 * k, c)
	if extra.is_valid():
		extra.call(self)


static func draw_body(ci: CanvasItem, chains: Array[PackedVector2Array], head: Vector2, head_r: float, w: float, c: Color) -> void:
	var edge := Color(0.04, 0.04, 0.07, 0.55 * c.a)
	for pass_i in 2:
		var ww := w + 5.0 if pass_i == 0 else w
		var cc := edge if pass_i == 0 else c
		if pass_i == 0 and c.a < 0.99:
			continue
		for i in chains.size():
			# Back limbs a bit darker, so arms and legs read apart.
			var lc := cc.darkened(0.22) if pass_i == 1 and i < 2 else cc
			for j in chains[i].size() - 1:
				ci.draw_line(chains[i][j], chains[i][j + 1], lc, ww)
			for p in chains[i]:
				ci.draw_circle(p, ww * 0.5, lc)
		ci.draw_circle(head, head_r + (2.5 if pass_i == 0 else 0.0), cc)
