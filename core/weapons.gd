class_name Weapons
## All weapons: numbers, what they do, how they look.
## kind "gun" fires `pellets` projectiles, "melee" hits in front, "special" runs its own branch in use().
## Keys: name kind ammo rate(s between uses) dmg color drop(chance weight)
##   optional: auto two speed spread(rad) pellets recoil(look) kick(push back) knock shake sfx muzzle(px) proj(Projectile fields) reach lunge

const DATA := {
	"pistol": {name = "PISTOL", kind = "gun", ammo = 12, rate = 0.18, dmg = 13.0, color = Color("c9d2e0"), drop = 10,
		speed = 2200.0, spread = 0.02, recoil = 0.5, kick = 50.0, sfx = "shoot_pistol", muzzle = 34.0},
	"shotgun": {name = "SHOTGUN", kind = "gun", ammo = 6, rate = 0.6, dmg = 9.0, color = Color("d98a4b"), drop = 8, two = true,
		speed = 1900.0, spread = 0.2, pellets = 7, recoil = 1.2, kick = 420.0, shake = 9.0, sfx = "shoot_shotgun", muzzle = 52.0, proj = {life = 0.35}},
	"sword": {name = "SWORD", kind = "melee", ammo = 16, rate = 0.26, dmg = 24.0, color = Color("e6edf7"), drop = 8,
		reach = 62.0, knock = 600.0, lunge = 260.0, sfx = "swing"},
}


static func random_id() -> String:
	var total := 0
	for id in DATA:
		total += DATA[id].drop
	var r := randi() % total
	for id in DATA:
		r -= DATA[id].drop
		if r < 0:
			return id
	return "pistol"


## Fire once. user may be null or any Node2D (bosses use this too, with team "enemy").
static func use(id: String, from: Vector2, aim: Vector2, team: String, _user: Node2D = null, dmg_mult := 1.0) -> void:
	var w: Dictionary = DATA[id]
	Sfx.play(w.get("sfx", "shoot_pistol"))
	if w.has("shake"):
		Fx.shake(w.shake)
	match w.kind:
		"gun":
			var tip: Vector2 = Combat.ray_end(from, from + aim * w.get("muzzle", 30.0))
			Fx.flash(tip, 20.0)
			for i in w.get("pellets", 1):
				var dir := aim.rotated(randf_range(-1, 1) * w.get("spread", 0.0))
				var fields := {team = team, dmg = w.dmg * dmg_mult, knock = w.get("knock", 200.0)}
				fields.merge(w.get("proj", {}), true)
				Projectile.spawn(tip, dir * w.speed * (randf_range(0.85, 1.1) if w.get("pellets", 1) > 1 else 1.0), fields)
		"melee":
			var at: Vector2 = from + aim * w.reach * 0.7
			for p in Game.world.get_tree().get_nodes_in_group("projectiles"):
				if p.team != team and p.reflectable and p.position.distance_to(at) < w.reach:
					p.reflect(aim)
					Fx.flash(p.position, 26)
					Sfx.play("parry")
			if Combat.hit_circle(at, w.reach * 0.75, w.dmg * dmg_mult, w.get("knock", 500.0), team, from) > 0:
				Fx.hitstop(0.05)
				Fx.flash(at, 30)
				Sfx.play("slash")


## Draws weapon `id` gripped at `at`, pointing along `angle`.
static func draw(ci: CanvasItem, id: String, at: Vector2, angle: float, alpha := 1.0, k := 1.0) -> void:
	var flip := -1.0 if absf(wrapf(angle, -PI, PI)) > PI / 2 else 1.0
	ci.draw_set_transform(at, angle, Vector2(k, k * flip))
	var dark := Color(0.13, 0.14, 0.18, alpha)
	var c := Color(DATA[id].color, alpha)
	match id:
		"pistol":
			ci.draw_rect(Rect2(-4, -8, 26, 8), dark)
			ci.draw_rect(Rect2(-2, -7, 22, 4), c)
			ci.draw_rect(Rect2(-4, -2, 8, 12), dark)
		"shotgun":
			ci.draw_rect(Rect2(-18, -5, 18, 9), c.darkened(0.3))
			ci.draw_rect(Rect2(0, -7, 42, 5), dark)
			ci.draw_rect(Rect2(8, -3, 18, 6), c)
		"sword":
			ci.draw_colored_polygon(PackedVector2Array([Vector2(8, -4), Vector2(60, -3), Vector2(70, 1), Vector2(60, 4), Vector2(8, 4)]), c)
			ci.draw_rect(Rect2(4, -10, 5, 20), Color(0.95, 0.75, 0.3, alpha))
			ci.draw_rect(Rect2(-9, -3, 14, 6), dark)
	ci.draw_set_transform(Vector2.ZERO)
