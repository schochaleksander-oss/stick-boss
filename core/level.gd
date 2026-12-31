class_name Level extends Node2D
## One boss arena, 1920x1080, everything on one screen. Override _build() and make_boss(), and
## _draw_back() for the scenery. Falling below y 1200 kills.

var sky_top := Color("2b2d4a")
var sky_bottom := Color("e88f6a")
var solid_color := Color("23243a")
var accent := Color("ff8a5c")  ## top edge of solids
var ambient := ""  ## "", "dust", "snow", "embers", "petals"
var spawns: Array[Vector2] = [Vector2(300, 700), Vector2(420, 700), Vector2(540, 700), Vector2(660, 700)]
var drop_x := Vector2(250, 1670)  ## weapons fall between these
var time := 0.0
var back := Node2D.new()  ## scenery canvas, redrawn each frame


func _ready() -> void:
	Game.world = self
	back.z_index = -100
	back.draw.connect(func():
		back.draw_polygon(PackedVector2Array([Vector2(-400, -400), Vector2(2320, -400), Vector2(2320, 1500), Vector2(-400, 1500)]),
			PackedColorArray([sky_top, sky_top, sky_bottom, sky_bottom]))
		_draw_back(back))
	add_child(back)
	_build()
	if ambient != "":
		_ambient()


func _process(delta: float) -> void:
	time += delta
	back.queue_redraw()


## Place solids, platforms, props.
func _build() -> void:
	pass


## Draw scenery with ci.draw_*. Use `time` for motion. Keep it calm and low in contrast: players must stand out.
func _draw_back(_ci: Node2D) -> void:
	pass


func make_boss() -> Boss:
	return Boss.new()


## A block. rect in world coordinates; the node's position is the middle of the rect, so you can tween it (moving = true).
func add_solid(rect: Rect2, moving := false, color := Color.TRANSPARENT) -> Solid:
	return _solid(rect, moving, false, color)


## A thin ledge you can jump through from below and drop through with down + jump.
func add_ledge(rect: Rect2, moving := false, color := Color.TRANSPARENT) -> Solid:
	return _solid(rect, moving, true, color)


## A block that breaks after hp damage from anyone.
func add_breakable(rect: Rect2, hp: float, color := Color("a8713d")) -> Solid:
	var s := _solid(rect, false, false, color)
	s.hp = hp
	s.max_hp = hp
	return s


func _solid(rect: Rect2, moving: bool, oneway: bool, color: Color) -> Solid:
	var s := Solid.new()
	s.size = rect.size
	s.position = rect.get_center()
	s.oneway = oneway
	s.sync_to_physics = moving
	s.color = solid_color if color == Color.TRANSPARENT else color
	s.accent = accent
	add_child(s)
	return s


## A box that can be pushed, shot and used as cover.
func add_crate(at: Vector2, size := 56.0, hp := 40.0) -> Crate:
	var c := Crate.new()
	c.position = at
	c.size = size
	c.hp = hp
	add_child(c)
	return c


func _ambient() -> void:
	var p := CPUParticles2D.new()
	p.amount = 90
	p.lifetime = 9.0
	p.preprocess = 9.0
	p.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
	p.emission_rect_extents = Vector2(1100, 600)
	p.position = Vector2(960, 500)
	p.gravity = Vector2.ZERO
	p.spread = 25.0
	p.scale_amount_min = 1.5
	p.scale_amount_max = 4.0
	p.z_index = -50
	match ambient:
		"snow":
			p.direction = Vector2(0.25, 1)
			p.initial_velocity_min = 60.0
			p.initial_velocity_max = 160.0
			p.color = Color(1, 1, 1, 0.75)
		"embers":
			p.direction = Vector2(0.1, -1)
			p.initial_velocity_min = 40.0
			p.initial_velocity_max = 130.0
			p.color = Color(2.4, 1.0, 0.3, 0.8)
		"petals":
			p.direction = Vector2(-1, 0.6)
			p.initial_velocity_min = 50.0
			p.initial_velocity_max = 120.0
			p.angular_velocity_max = 90.0
			p.scale_amount_max = 6.0
			p.color = Color("ffc2d6")
		_:
			p.spread = 180.0
			p.initial_velocity_max = 20.0
			p.color = Color(1, 1, 1, 0.25)
	add_child(p)


class Solid extends AnimatableBody2D:
	var size := Vector2(100, 40)
	var color := Color.GRAY
	var accent := Color.WHITE
	var oneway := false
	var hp := 0.0  ## > 0 = breakable
	var max_hp := 0.0
	var flash := 0.0
	signal broken

	func _ready() -> void:
		collision_layer = Combat.ONEWAY if oneway else Combat.WORLD
		collision_mask = 0
		var c := CollisionShape2D.new()
		var r := RectangleShape2D.new()
		r.size = size
		c.shape = r
		c.one_way_collision = oneway
		add_child(c)

	func take_hit(dmg: float, _knock: Vector2, _from: Vector2) -> bool:
		if hp <= 0.0:
			return false
		hp -= dmg
		flash = 1.0
		queue_redraw()
		if hp <= 0.0:
			for i in 5:
				Fx.burst(global_position + Vector2(randf_range(-0.5, 0.5), randf_range(-0.5, 0.5)) * size, color, 8, 380, Vector2.UP, 180, 14, 0.8)
			Sfx.play("crumble")
			broken.emit()
			queue_free()
		return true

	func _process(delta: float) -> void:
		if flash > 0.0:
			flash = move_toward(flash, 0.0, delta * 7.0)
			queue_redraw()

	func _draw() -> void:
		var r := Rect2(-size / 2, size)
		var b := StyleBoxFlat.new()
		b.set_corner_radius_all(int(minf(8.0, size.y * 0.5)))
		b.bg_color = color.lerp(Color.WHITE, flash * 0.6)
		draw_style_box(b, r)
		var top := StyleBoxFlat.new()
		top.set_corner_radius_all(4)
		top.bg_color = accent if hp <= 0.0 else color.lightened(0.25)
		draw_style_box(top, Rect2(r.position, Vector2(size.x, minf(7.0, size.y * 0.5))))
		if max_hp > 0.0 and hp < max_hp * 0.7:
			var d := Color(0, 0, 0, 0.5)
			draw_polyline(PackedVector2Array([r.position + size * Vector2(0.2, 0), size * Vector2(-0.1, -0.1), size * Vector2(-0.2, 0.2), size * Vector2(0.05, 0.5)]), d, 3)
			if hp < max_hp * 0.35:
				draw_polyline(PackedVector2Array([size * Vector2(0.4, -0.5), size * Vector2(0.15, 0.0), size * Vector2(0.35, 0.5)]), d, 3)


class Crate extends RigidBody2D:
	var size := 56.0
	var hp := 40.0
	var flash := 0.0

	func _ready() -> void:
		collision_layer = Combat.WORLD
		collision_mask = Combat.WORLD | Combat.ONEWAY | Combat.PLAYERS
		mass = 2.0
		var c := CollisionShape2D.new()
		var r := RectangleShape2D.new()
		r.size = Vector2(size, size)
		c.shape = r
		add_child(c)

	func take_hit(dmg: float, knock: Vector2, _from: Vector2) -> bool:
		if hp <= 0.0:
			return false
		hp -= dmg
		flash = 1.0
		apply_central_impulse(knock * 0.8)
		if hp <= 0.0:
			Fx.burst(global_position, Color("a8713d"), 18, 420, Vector2.UP, 180, 13, 0.8)
			Sfx.play("crumble", 0.8, 1.3)
			queue_free()
		return true

	func _process(delta: float) -> void:
		flash = move_toward(flash, 0.0, delta * 7.0)
		if position.y > 1400.0:
			queue_free()
		queue_redraw()

	func _draw() -> void:
		var h := size / 2
		draw_rect(Rect2(-h, -h, size, size), Color("7a4e28").lerp(Color.WHITE, flash * 0.7))
		draw_rect(Rect2(-h + 5, -h + 5, size - 10, size - 10), Color("a8713d").lerp(Color.WHITE, flash * 0.7))
		draw_line(Vector2(-h + 6, -h + 6), Vector2(h - 6, h - 6), Color("7a4e28"), 7)
		draw_rect(Rect2(-h, -h, size, size), Color("5b3819"), false, 4)
