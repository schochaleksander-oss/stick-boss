class_name WeaponPickup extends RigidBody2D
## A weapon that lies, falls or is thrown. Players take it by touching it with empty hands.

var id := ""
var ammo := 0
var age := 0.0
var _thrown := false
var _ground := 0.0
var _no_grab := 0.0
var _chute := false


## amount -1 = full. chute = falls slowly from the sky.
static func spawn(weapon_id: String, at: Vector2, amount := -1, chute := false) -> WeaponPickup:
	var p := WeaponPickup.new()
	p.id = weapon_id
	p.ammo = Weapons.DATA[weapon_id].ammo if amount < 0 else amount
	p.position = at
	p._chute = chute
	Game.world.add_child(p)
	return p


func throw(v: Vector2) -> void:
	_thrown = true
	_no_grab = 0.4
	linear_velocity = v
	angular_velocity = 25.0 * signf(v.x)


func _ready() -> void:
	if ammo > 0:
		add_to_group("weapon_pickups")
	collision_layer = Combat.PICKUPS
	collision_mask = Combat.WORLD | Combat.ONEWAY
	continuous_cd = CCD_MODE_CAST_RAY
	z_index = 4
	var c := CollisionShape2D.new()
	var s := RectangleShape2D.new()
	s.size = Vector2(44, 14)
	c.shape = s
	add_child(c)
	if _chute:
		gravity_scale = 0.0
		linear_velocity = Vector2(0, 260)


func _physics_process(delta: float) -> void:
	age += delta
	_no_grab -= delta
	if _chute and get_contact_or_floor():
		_chute = false
		gravity_scale = 1.0
	if _thrown:
		if Combat.hit_circle(position, 24.0, 16.0, 500.0, "player") > 0:
			_thrown = false
			linear_velocity = linear_velocity * -0.25 + Vector2(0, -350)
			Fx.hitstop(0.04)
			Sfx.play("hit")
		elif linear_velocity.length() < 350.0:
			_thrown = false
	if ammo <= 0:
		if age > 1.2:
			queue_free()
		return
	if linear_velocity.length() < 40.0:
		_ground += delta
	if _ground > 14.0 or position.y > 1300.0:
		queue_free()
	if _no_grab <= 0.0:
		for f in Combat.players():
			if f.weapon == "" and f.age > 0.0 and Rect2(f.global_position + Vector2(-34, -100), Vector2(68, 112)).has_point(position):
				f.give(id)
				f.ammo = ammo
				queue_free()
				return
	queue_redraw()


func get_contact_or_floor() -> bool:
	return Combat.ray_end(position, position + Vector2(0, 40), Combat.WORLD | Combat.ONEWAY).y < position.y + 39.0


func _draw() -> void:
	var a := 1.0
	if _ground > 11.0:
		a = 0.4 + 0.6 * absf(sin(age * 12.0))
	if _chute:
		draw_set_transform(Vector2.ZERO, -rotation)
		draw_line(Vector2(-14, 0), Vector2(-26, -42), Color(1, 1, 1, 0.6), 2)
		draw_line(Vector2(14, 0), Vector2(26, -42), Color(1, 1, 1, 0.6), 2)
		draw_colored_polygon(PackedVector2Array([Vector2(-32, -40), Vector2(-24, -60), Vector2(0, -70), Vector2(24, -60), Vector2(32, -40)]), Color("f2f2f7"))
	Weapons.draw(self, id, Vector2.ZERO, 0.0, a, 1.0)
	draw_set_transform(Vector2.ZERO)
	if not _thrown and ammo > 0:
		draw_circle(Vector2.ZERO, 30.0, Color(Weapons.DATA[id].color, 0.1 + 0.05 * sin(age * 5.0)))
