extends Node
## Autoload "Fx": shake, hit stop, particles, rings, pop-up text and attack warnings.
## Colours above 1.0 glow.

var shake_power := 0.0
var _stop := 0.0
var _slow := 0.0
var _slow_scale := 1.0


func _process(delta: float) -> void:
	var real := delta / maxf(Engine.time_scale, 0.001)
	shake_power = move_toward(shake_power, 0.0, real * (18.0 + shake_power * 4.0))
	if _stop <= 0.0 and _slow <= 0.0:
		return
	_stop -= real
	_slow -= real
	Engine.time_scale = 0.05 if _stop > 0.0 else (_slow_scale if _slow > 0.0 else 1.0)


## power: 4 = shot, 12 = heavy hit, 30 = huge
func shake(power: float) -> void:
	shake_power = maxf(shake_power, power * Game.shake)


## Freeze the game for a blink. 0.03 = hit, 0.1 = heavy.
func hitstop(seconds: float) -> void:
	_stop = maxf(_stop, seconds)


func slowmo(seconds: float, scale := 0.3) -> void:
	_slow = seconds
	_slow_scale = scale


## Sparks/debris. spread in degrees (180 = all sides).
func burst(pos: Vector2, color: Color, count := 12, speed := 400.0, dir := Vector2.UP, spread := 180.0, size := 6.0, life := 0.5, gravity := 900.0) -> void:
	if not is_instance_valid(Game.world):
		return
	var p := CPUParticles2D.new()
	p.position = pos
	p.z_index = 20
	p.one_shot = true
	p.explosiveness = 1.0
	p.amount = maxi(count, 1)
	p.lifetime = life
	p.direction = dir
	p.spread = spread
	p.gravity = Vector2(0, gravity)
	p.initial_velocity_min = speed * 0.3
	p.initial_velocity_max = speed
	p.angle_max = 360.0
	p.angular_velocity_max = 500.0
	p.damping_min = speed * 0.5
	p.damping_max = speed
	p.scale_amount_min = size * 0.4
	p.scale_amount_max = size
	p.scale_amount_curve = _shrink()
	p.color = color
	p.finished.connect(p.queue_free)
	Game.world.add_child(p)
	p.emitting = true


## Soft round puffs that grow and fade.
func smoke(pos: Vector2, color := Color(0.8, 0.8, 0.85, 0.5), count := 6, size := 26.0, speed := 120.0) -> void:
	for i in count:
		var d := Vector2.from_angle(randf() * TAU) * randf_range(0.2, 1.0) * speed
		_shape(pos, "puff", color, size * randf_range(0.6, 1.2), randf_range(0.4, 0.8), d)


## Shock ring growing to radius.
func ring(pos: Vector2, radius: float, color := Color(1.6, 1.6, 1.6), time := 0.35) -> void:
	_shape(pos, "ring", color, radius, time)


## Bright filled flash that shrinks (muzzle, hit, explosion core).
func flash(pos: Vector2, radius: float, color := Color(2.5, 2.2, 1.5), time := 0.12) -> void:
	_shape(pos, "flash", color, radius, time)


## Pop-up word ("POW", "PARRY").
func text(pos: Vector2, words: String, color := Color.WHITE, size := 40) -> void:
	var s := _shape(pos, "text", color, size, 0.7, Vector2(0, -90))
	s.words = words


## Straight glowing line that fades (hitscan, lightning uses many).
func line(from: Vector2, to: Vector2, color := Color(2, 2, 2), width := 6.0, time := 0.15) -> void:
	var s := _shape(from, "line", color, width, time)
	s.to = to - from


## Attack warnings: a red area that fills during `time`, then is gone. Deals no damage itself.
func warn_circle(pos: Vector2, radius: float, time: float, color := Color(1.6, 0.25, 0.2)) -> Node2D:
	return _shape(pos, "warn_circle", color, radius, time)


func warn_line(from: Vector2, to: Vector2, width: float, time: float, color := Color(1.6, 0.25, 0.2)) -> Node2D:
	var s := _shape(from, "warn_line", color, width, time)
	s.to = to - from
	return s


func _shape(pos: Vector2, kind: String, color: Color, size: float, time: float, vel := Vector2.ZERO) -> FxShape:
	var s := FxShape.new()
	s.position = pos
	s.kind = kind
	s.color = color
	s.size = size
	s.time = maxf(time, 0.01)
	s.vel = vel
	s.z_index = 2 if kind.begins_with("warn") else 21
	if is_instance_valid(Game.world):
		Game.world.add_child(s)
	else:
		s.queue_free()
	return s


var _shrink_curve: Curve
func _shrink() -> Curve:
	if _shrink_curve == null:
		_shrink_curve = Curve.new()
		_shrink_curve.add_point(Vector2(0, 1))
		_shrink_curve.add_point(Vector2(1, 0))
	return _shrink_curve


class FxShape extends Node2D:
	var kind := ""
	var color := Color.WHITE
	var size := 10.0
	var time := 1.0
	var vel := Vector2.ZERO
	var to := Vector2.ZERO
	var words := ""
	var age := 0.0

	func _process(delta: float) -> void:
		age += delta
		position += vel * delta
		vel *= exp(-3.0 * delta)
		if age >= time:
			queue_free()
		queue_redraw()

	func _draw() -> void:
		var t := clampf(age / time, 0.0, 1.0)
		var c := color
		match kind:
			"puff":
				c.a *= 1.0 - t
				draw_circle(Vector2.ZERO, size * (0.5 + t), c)
			"ring":
				c.a *= 1.0 - t
				draw_arc(Vector2.ZERO, size * (1.0 - pow(1.0 - t, 3.0)), 0, TAU, 48, c, maxf(1.0, 16.0 * (1.0 - t)))
			"flash":
				draw_circle(Vector2.ZERO, size * (1.0 - t), c)
			"line":
				draw_line(Vector2.ZERO, to, c, maxf(0.5, size * (1.0 - t)))
			"text":
				var s := 1.0 + 0.6 * maxf(0.0, 1.0 - t * 6.0)
				c.a *= clampf((1.0 - t) * 2.5, 0.0, 1.0)
				draw_set_transform(Vector2.ZERO, 0.0, Vector2(s, s))
				var w := UI.FONT_BIG.get_string_size(words, HORIZONTAL_ALIGNMENT_LEFT, -1, int(size)).x
				draw_string_outline(UI.FONT_BIG, Vector2(-w / 2, 0), words, HORIZONTAL_ALIGNMENT_LEFT, -1, int(size), 10, Color(0.05, 0.05, 0.08, c.a))
				draw_string(UI.FONT_BIG, Vector2(-w / 2, 0), words, HORIZONTAL_ALIGNMENT_LEFT, -1, int(size), c)
			"warn_circle":
				var blink := 0.7 + 0.3 * sin(age * 30.0)
				draw_circle(Vector2.ZERO, size * t, Color(c, 0.22))
				draw_arc(Vector2.ZERO, size, 0, TAU, 48, Color(c, 0.8 * blink), 4.0)
			"warn_line":
				var blink := 0.7 + 0.3 * sin(age * 30.0)
				draw_line(Vector2.ZERO, to, Color(c, 0.16), size)
				draw_line(Vector2.ZERO, to, Color(c, 0.35), size * t)
				var n := to.orthogonal().normalized() * size * 0.5
				draw_line(n, to + n, Color(c, 0.8 * blink), 3.0)
				draw_line(-n, to - n, Color(c, 0.8 * blink), 3.0)
