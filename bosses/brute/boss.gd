extends Boss
## BIG STICK: a giant stick man. Punches, slams, leaps, throws crates; phase 3 is angry and red.

const K := 3.1
const GRAVITY := 2600.0

var rig := StickRig.new()
var face := -1.0
var _walk := 0.0
var _rock := false  ## holding a boulder
var _fly := false
var _hands: Array[HurtBox] = []


func _init() -> void:
	super()
	max_hp = 1300.0


func _ready() -> void:
	var c := CollisionShape2D.new()
	var s := CapsuleShape2D.new()
	s.radius = 34
	s.height = 230
	c.shape = s
	c.position.y = -115
	add_child(c)
	var head := CircleShape2D.new()
	head.radius = 48
	add_hurtbox(head, Vector2(0, -256), 0.0, 1.4)
	rig.k = K
	rig.width = 8.0
	rig.color = color
	rig.stiffness = 420.0
	rig.damping = 22.0
	rig.extra = _draw_face
	rig.hand_goal = [null, null]
	add_child(rig)


func aim_point() -> Vector2:
	return global_position + Vector2(0, -170)


func _enter() -> void:
	position.y = -500
	face = -1.0


func _intro() -> void:
	await wait(0.3)
	_fly = true
	velocity = Vector2(0, 1500)
	await _landed()
	_slam_fx(30)
	await wait(0.45)
	rig.hand_goal = [Vector2(-90, -330), Vector2(90, -330)]
	Sfx.play("boss_roar")
	Fx.shake(16)
	await wait(0.8)
	rig.hand_goal = [null, null]


func _physics_process(delta: float) -> void:
	super(delta)
	if not dead:
		velocity.x = _walk if not _fly else velocity.x
		velocity.y += GRAVITY * delta
		move_and_slide()
		position.x = clampf(position.x, 170, 1750)
	rig.vel = velocity
	rig.grounded = is_on_floor()
	rig.aim = Vector2(face, 0.12)
	rig.flash = flash
	rig.color = color if phase < 3 else color.lerp(Color(1.9, 0.35, 0.2), 0.5 + 0.3 * sin(age * 9.0))
	rig.tick(delta)


func _attack() -> void:
	_look()
	var gap := absf(target_pos(true).x - position.x)
	var picks: Array[Callable] = [_stomp_walk, _leap, _throw]
	if gap < 330:
		picks = [_punches, _slam, _punches]
	elif phase >= 2:
		picks.append(_dash)
	await picks.pick_random().call()
	await wait([0.75, 0.5, 0.3][phase - 1])


func _look() -> void:
	face = signf(target_pos(true).x - position.x + 0.01)


## Two or three huge punches, each with a wind-up you can read.
func _punches() -> void:
	for i in 1 + phase:
		_look()
		var aim := (target_pos(true) - (global_position + Vector2(0, -200))).normalized()
		aim = (aim * Vector2(1, 0.7)).normalized()
		var hand := i % 2
		var shoulder := Vector2(0, -200)
		rig.hand_goal[hand] = shoulder - aim * 95 + Vector2(0, -20)
		var reach := shoulder + aim * 215
		Fx.warn_circle(global_position + reach, 74, 0.42)
		Sfx.play("charge", 0.5, 1.5)
		await wait(0.42)
		rig.hand_goal[hand] = reach
		rig.push(aim * 500)
		Sfx.play("whoosh")
		await wait(0.07)
		if Combat.hit_circle(global_position + reach, 78, 22, 1100, "enemy", global_position + shoulder) > 0:
			Fx.hitstop(0.08)
			Fx.text(global_position + reach, ["POW", "BAM", "WHACK"].pick_random(), Color(2, 1.5, 0.4), 60)
		Fx.shake(8)
		await wait(0.16)
		rig.hand_goal[hand] = null
	await wait(0.15)


## Both fists over the head, then a floor hit that sends waves both ways.
func _slam() -> void:
	_look()
	rig.hand_goal = [Vector2(30 * face, -350), Vector2(-10 * face, -350)]
	Sfx.play("warn")
	var at := global_position + Vector2(face * 120, 0)
	Fx.warn_circle(at, 120, 0.7)
	await wait(0.7)
	rig.hand_goal = [Vector2(130 * face, -6), Vector2(100 * face, -6)]
	rig.crouch = 1.0
	await wait(0.08)
	Combat.hit_circle(at, 125, 28, 1200, "enemy")
	_slam_fx(22)
	_waves(at)
	await wait(0.4)
	rig.crouch = 0.0
	rig.hand_goal = [null, null]


func _waves(at: Vector2) -> void:
	for dir in [-1.0, 1.0]:
		var speed := 620.0 + phase * 90.0
		Projectile.spawn(at + Vector2(dir * 60, -24), Vector2(dir * speed, 0), {
			team = "enemy", dmg = 14.0, knock = 700.0, radius = 24.0, life = 2.2, walls = false, turn = false,
			reflectable = false, art = _draw_wave})


func _draw_wave(p: Projectile) -> void:
	var d := signf(p.vel.x)
	var h := 46.0 + 10.0 * sin(p.age * 40.0)
	p.draw_colored_polygon(PackedVector2Array([Vector2(-60 * d, 24), Vector2(-10 * d, 24 - h * 0.6), Vector2(22 * d, 24 - h), Vector2(28 * d, 24)]), Color(2.0, 1.2, 0.5, 0.9))


## Walks at the player, each step shakes the floor.
func _stomp_walk() -> void:
	_look()
	_walk = face * (240 + phase * 70)
	for i in 5:
		await wait(0.24)
		Fx.shake(5)
		Fx.smoke(global_position, Color(1, 1, 1, 0.25), 3, 20, 120)
		Sfx.play("slam", 0.35, 1.5)
		if absf(target_pos(true).x - position.x) < 200:
			break
	_walk = 0.0


## Jumps where the player stands; lands with a bang.
func _leap() -> void:
	for i in (2 if phase == 3 else 1):
		_look()
		rig.crouch = 1.0
		await wait(0.35)
		rig.crouch = 0.0
		var to := clampf(target_pos().x, 200, 1720)
		var air := 0.95
		_fly = true
		velocity = Vector2((to - position.x) / air, -GRAVITY * air * 0.5)
		position.y -= 4
		Sfx.play("jump", 1.0, 0.5)
		Fx.warn_circle(Vector2(to, 850), 150, air)
		await wait(0.2)
		await _landed()
		Combat.hit_circle(global_position + Vector2(0, -30), 155, 30, 1200, "enemy")
		_slam_fx(26)
		if phase >= 2:
			_waves(global_position)
		await wait(0.35)


## Waits until the feet are on the floor (at most 2.5 s).
func _landed() -> void:
	for i in 120:
		await wait(0.02)
		if is_on_floor():
			break
	_fly = false
	velocity.x = 0.0


func _slam_fx(power: float) -> void:
	Sfx.play("slam")
	Fx.shake(power)
	Fx.ring(global_position, 260, Color(1.8, 1.4, 0.9), 0.4)
	Fx.burst(global_position, Color("c9a07a"), 26, 800, Vector2.UP, 75, 13, 0.8)
	Fx.smoke(global_position, Color(1, 0.9, 0.8, 0.35), 8, 40, 420)


## Rips a rock out of the roof and throws it. Can be parried back.
func _throw() -> void:
	for i in (2 if phase >= 2 else 1):
		_look()
		rig.hand_goal = [Vector2(60 * face, 0), Vector2(20 * face, 0)]
		rig.crouch = 1.0
		await wait(0.25)
		Sfx.play("crumble")
		Fx.burst(global_position + Vector2(50 * face, 0), Color("8a6a5a"), 12, 400)
		_rock = true
		rig.crouch = 0.0
		rig.hand_goal = [Vector2(28, -350), Vector2(-28, -350)]
		await wait(0.55)
		_rock = false
		var from := global_position + Vector2(0, -350)
		var to := target_pos()
		var t := clampf(from.distance_to(to) / 1000.0, 0.4, 0.9)
		rig.hand_goal = [Vector2(150 * face, -240), Vector2(130 * face, -220)]
		Projectile.spawn(from, (to - from) / t - Vector2(0, 1400 * t * 0.5), {
			team = "enemy", dmg = 22.0, knock = 1000.0, gravity = 1400.0, radius = 36.0, turn = false, art = _draw_rock,
			on_end = _rock_break})
		Sfx.play("throw", 1.0, 0.6)
		await wait(0.35)
		rig.hand_goal = [null, null]


func _rock_break(p: Projectile) -> void:
	Fx.burst(p.position, Color("8a6a5a"), 20, 600, Vector2.UP, 180, 15, 0.8)
	Fx.shake(9)
	Sfx.play("crumble")


func _draw_rock(p: Projectile) -> void:
	_rock_shape(p, Vector2.ZERO, p.age * 5.0)


func _rock_shape(ci: CanvasItem, at: Vector2, angle: float) -> void:
	var pts := PackedVector2Array()
	for i in 9:
		pts.append(at + Vector2.from_angle(angle + i * TAU / 9.0) * (38.0 + (i * 13 % 5) * 3.0))
	ci.draw_colored_polygon(pts, Color("5d4650"))
	ci.draw_circle(at + Vector2.from_angle(angle + 1.0) * 14.0, 8, Color("7a5f68"))
	ci.draw_circle(at + Vector2.from_angle(angle + 3.4) * 18.0, 6, Color("4a3742"))


## Runs through the whole arena, fists first. Jump over or use a ledge.
func _dash() -> void:
	_look()
	rig.hand_goal = [Vector2(-60 * face, -190), Vector2(-80 * face, -150)]
	var end_x := 1740.0 if face > 0 else 180.0
	Fx.warn_line(global_position + Vector2(0, -80), Vector2(end_x, position.y - 80), 160, 0.6)
	Sfx.play("warn")
	await wait(0.6)
	rig.hand_goal = [Vector2(130 * face, -190), Vector2(140 * face, -120)]
	_walk = face * (1150 + phase * 100)
	Sfx.play("whoosh", 1.0, 0.6)
	var steps := int(absf(end_x - position.x) / absf(_walk) / 0.03) + 1
	for i in steps:
		await wait(0.03)
		Combat.hit_circle(global_position + Vector2(face * 90, -120), 95, 24, 1200, "enemy", global_position)
		if i % 3 == 0:
			Fx.smoke(global_position, Color(1, 1, 1, 0.3), 2, 26, 100)
	_walk = 0.0
	_slam_fx(18)
	rig.hand_goal = [null, null]
	await wait(0.6)


func _interrupt() -> void:
	_walk = 0.0
	_fly = false
	_rock = false
	rig.crouch = 0.0
	rig.hand_goal = [null, null]


func _phase_in(new_phase: int) -> void:
	await _landed()
	rig.hand_goal = [Vector2(-110, -300), Vector2(110, -300)]
	await super(new_phase)
	rig.hand_goal = [null, null]


func _death() -> void:
	for i in 6:
		rig.push(Vector2(randf_range(-900, 900), -300))
		Combat.explode(aim_point() + Vector2(randf_range(-90, 90), randf_range(-90, 90)), 70, 0, "player")
		await wait(0.16)
	Ragdoll.from_rig(rig, Vector2(-face * 700, -900))
	rig.hide()
	Fx.shake(30)
	await wait(1.0)


func _draw_face(r: StickRig) -> void:
	var h := r.pos[StickRig.HEAD]
	var angry := 4.0 + phase * 3.0
	for s in [-1.0, 1.0]:
		var e := h + Vector2(face * 14 + s * 13, -2)
		r.draw_circle(e, 7, Color(2.2, 2.0, 1.4) if phase == 3 else Color.WHITE)
		r.draw_circle(e + Vector2(face * 2.5, 1), 3.2, Color(0.1, 0.05, 0.1))
		r.draw_line(e + Vector2(-9 * s, -9 + angry * 0.8), e + Vector2(9 * s, -9 - angry * 0.2), Color(0.12, 0.05, 0.1), 6)
	# headband
	var tail := h + Vector2(-face * 38, -16)
	r.draw_line(h + Vector2(-38, -20), h + Vector2(38, -20), Color("f4efe6"), 11)
	for i in 2:
		r.draw_polyline(PackedVector2Array([tail, tail + Vector2(-face * 30, 6 + i * 12 + sin(age * 7 + i) * 7), tail + Vector2(-face * 62, 16 + i * 16 + sin(age * 7 + i + 1) * 12)]), Color("f4efe6"), 8)
	if _rock:
		_rock_shape(r, (r.pos[StickRig.HAND_F] + r.pos[StickRig.HAND_B]) * 0.5 + Vector2(0, -36), 0.0)
