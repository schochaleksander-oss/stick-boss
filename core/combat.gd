class_name Combat
## Damage helpers. team = who attacks: "player" or "enemy".
## Everything that can be hurt has: take_hit(dmg: float, knock: Vector2, from: Vector2) -> bool

const WORLD := 1
const PLAYERS := 2
const ENEMIES := 4
const PICKUPS := 8
const ONEWAY := 16


static func target_mask(team: String) -> int:
	return (ENEMIES if team == "player" else PLAYERS) | WORLD


## Living players.
static func players() -> Array[Fighter]:
	var out: Array[Fighter] = []
	for p in (Engine.get_main_loop() as SceneTree).get_nodes_in_group("players"):
		if p is Fighter and not p.dead:
			out.append(p)
	return out


## Hurts everything of the other side that a shape touches, once each. Returns how many were hit.
static func hit_shape(shape: Shape2D, xf: Transform2D, dmg: float, knock: float, team: String, from := Vector2.INF) -> int:
	if not is_instance_valid(Game.world):
		return 0
	var q := PhysicsShapeQueryParameters2D.new()
	q.shape = shape
	q.transform = xf
	q.collision_mask = target_mask(team)
	q.collide_with_areas = true
	var origin := xf.origin if from == Vector2.INF else from
	var done := {}
	var hits := 0
	for r in Game.world.get_world_2d().direct_space_state.intersect_shape(q, 32):
		var n: Object = r.collider
		if n == null or not n.has_method("take_hit"):
			continue
		var key: Object = n.boss if n is HurtBox else n
		if done.has(key):
			continue
		done[key] = true
		var at: Vector2 = n.global_position
		if n is Fighter:
			at += Vector2(0, -46)
		var dir := (at - origin).normalized()
		if n.take_hit(dmg, dir * knock, origin):
			hits += 1
	return hits


static func hit_circle(center: Vector2, radius: float, dmg: float, knock: float, team: String, from := Vector2.INF) -> int:
	var s := CircleShape2D.new()
	s.radius = radius
	return hit_shape(s, Transform2D(0, center), dmg, knock, team, from)


## Everything along a thick line (lasers, spears). Goes through walls: cut it with ray_end() first.
static func hit_line(a: Vector2, b: Vector2, width: float, dmg: float, knock: float, team: String) -> int:
	var s := RectangleShape2D.new()
	s.size = Vector2(maxf(a.distance_to(b), 1.0), width)
	return hit_shape(s, Transform2D((b - a).angle(), (a + b) * 0.5), dmg, knock, team, a)


## Where a ray hits the solid world (or its end).
static func ray_end(from: Vector2, to: Vector2, mask := WORLD) -> Vector2:
	var q := PhysicsRayQueryParameters2D.create(from, to, mask)
	var r := Game.world.get_world_2d().direct_space_state.intersect_ray(q)
	return r.position if r else to


## Boom with looks, sound and damage. Hurts only the other team (and breakables).
static func explode(pos: Vector2, radius: float, dmg: float, team: String, color := Color(2.4, 1.1, 0.35)) -> void:
	hit_circle(pos, radius, dmg, 900.0, team)
	Fx.flash(pos, radius * 0.9, Color(2.6, 2.3, 1.7), 0.14)
	Fx.ring(pos, radius * 1.25, color)
	Fx.burst(pos, color, 26, radius * 7.0, Vector2.UP, 180, 11, 0.6)
	Fx.smoke(pos, Color(0.25, 0.22, 0.25, 0.6), 8, radius * 0.4, radius * 2.0)
	Fx.shake(clampf(radius * 0.13, 6, 28))
	Sfx.play("explosion", 1.0, clampf(110.0 / radius, 0.6, 1.4))
