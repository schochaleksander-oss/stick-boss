class_name Projectile extends Node2D
## Anything that flies and hurts. Make one with Projectile.spawn(pos, vel, {field: value, ...}).

var vel := Vector2.ZERO
var team := "enemy"
var dmg := 10.0
var knock := 300.0
var radius := 5.0
var color := Color(2.4, 1.8, 0.6)
var style := "bullet"  ## "bullet" (streak), "ball", "rocket", or "" and set `art`
var art := Callable()  ## func(p: Projectile): draw it yourself with p.draw_*; the node is turned along vel if `turn`
var turn := true
var gravity := 0.0
var life := 4.0
var bounces := 0
var pierce := 0
var homing := 0.0  ## turn speed in rad/s to the nearest target
var explode_r := 0.0  ## > 0: boom of this radius with `dmg`
var trail := false
var walls := true  ## false = flies through the world
var reflectable := true
var on_hit := Callable()  ## func(target: Object, p: Projectile), after damage
var on_end := Callable()  ## func(p: Projectile), when it stops at a wall, on a target or at end of life
var age := 0.0
var _done := []


static func spawn(at: Vector2, velocity: Vector2, fields := {}) -> Projectile:
	var p := Projectile.new()
	p.position = at
	p.vel = velocity
	for f in fields:
		p.set(f, fields[f])
	p.z_index = 8
	p.add_to_group("projectiles")
	Game.world.add_child(p)
	return p


func reflect(dir: Vector2) -> void:
	team = "player"
	vel = dir * maxf(vel.length() * 1.3, 700.0)
	dmg *= 1.5
	gravity = 0.0
	life = maxf(life, 2.0)
	_done.clear()


func _physics_process(delta: float) -> void:
	age += delta
	if age > life:
		end()
		return
	vel.y += gravity * delta
	if homing > 0.0:
		var t := _nearest()
		if t != Vector2.INF:
			vel = vel.rotated(clampf(vel.angle_to(t - position), -homing * delta, homing * delta))
	var to := position + vel * delta
	var space := get_world_2d().direct_space_state
	# Thin ones use a ray so they never skip a target; fat ones also a circle.
	var mask := Combat.target_mask(team)
	if not walls:
		mask &= ~Combat.WORLD
	var q := PhysicsRayQueryParameters2D.create(position, to + vel.normalized() * radius, mask)
	q.collide_with_areas = true
	q.hit_from_inside = true
	var hit := space.intersect_ray(q)
	if hit and _touch(hit.collider, hit.position, hit.normal):
		return
	if radius > 7.0:
		var s := CircleShape2D.new()
		s.radius = radius
		var sq := PhysicsShapeQueryParameters2D.new()
		sq.shape = s
		sq.transform = Transform2D(0, to)
		sq.collision_mask = mask & ~Combat.WORLD
		sq.collide_with_areas = true
		for r in space.intersect_shape(sq, 6):
			if _touch(r.collider, to, Vector2.ZERO):
				return
	if not hit or hit.normal == Vector2.ZERO or bounces < 0:
		position = to
	if not Rect2(-500, -900, 2920, 2400).has_point(position):
		queue_free()
	if turn:
		rotation = vel.angle()
	if trail and randf() < delta * 40.0:
		Fx.smoke(position, Color(color.r * 0.4, color.g * 0.4, color.b * 0.4, 0.4), 1, radius * 1.4, 20)
	queue_redraw()


## True if the projectile is finished or was turned around.
func _touch(target: Object, at: Vector2, normal: Vector2) -> bool:
	if target == null:
		return false
	var key: Object = target.boss if target is HurtBox else target
	if key in _done:
		return false
	if target is Fighter and reflectable and target.parrying(position):
		target.take_hit(0.0, Vector2.ZERO, position)
		reflect(target.input.aim)
		return true
	var hurtable := target.has_method("take_hit")
	if not hurtable:
		if normal == Vector2.ZERO:
			return false
		if bounces > 0:
			bounces -= 1
			position = at + normal * (radius + 1.0)
			vel = vel.bounce(normal) * 0.85
			Fx.burst(at, color, 4, 200, normal, 60, 5, 0.25)
			return true
	position = at
	if explode_r <= 0.0 and hurtable:
		_done.append(key)
		target.take_hit(dmg, vel.normalized() * knock, position - vel.normalized() * 30.0)
	if on_hit.is_valid():
		on_hit.call(target, self)
	Fx.burst(at, color, 6, 320, -vel.normalized(), 50, 6, 0.3)
	if hurtable and pierce > 0:
		pierce -= 1
		return false
	end()
	return true


func end() -> void:
	if is_queued_for_deletion():
		return
	if explode_r > 0.0:
		Combat.explode(position, explode_r, dmg, team)
	if on_end.is_valid():
		on_end.call(self)
	queue_free()


func _nearest() -> Vector2:
	var best := Vector2.INF
	for n in get_tree().get_nodes_in_group("enemies" if team == "player" else "players"):
		if n is Fighter and n.dead:
			continue
		var p: Vector2 = n.center() if n is Fighter else (n.aim_point() if n.has_method("aim_point") else n.global_position)
		if best == Vector2.INF or position.distance_squared_to(p) < position.distance_squared_to(best):
			best = p
	return best


func _draw() -> void:
	if art.is_valid():
		art.call(self)
		return
	match style:
		"bullet":
			var l := minf(vel.length() * 0.022, age * vel.length())
			draw_line(Vector2(-l, 0), Vector2.ZERO, Color(color, 0.45), radius * 1.7)
			draw_line(Vector2(-l * 0.5, 0), Vector2.ZERO, color, radius)
		"ball":
			draw_circle(Vector2.ZERO, radius * 1.35, Color(color, 0.3))
			draw_circle(Vector2.ZERO, radius, color)
			draw_circle(Vector2.ZERO, radius * 0.5, Color(2.4, 2.4, 2.4))
		"rocket":
			var r := radius
			draw_colored_polygon(PackedVector2Array([Vector2(-2.4 * r, -r), Vector2(r, -r), Vector2(2.6 * r, 0), Vector2(r, r), Vector2(-2.4 * r, r)]), Color("d8dde6"))
			draw_colored_polygon(PackedVector2Array([Vector2(r, -r), Vector2(2.6 * r, 0), Vector2(r, r)]), Color("e8483f"))
			draw_circle(Vector2(-3.0 * r, 0), r * randf_range(0.7, 1.3), Color(2.6, 1.4, 0.4))
