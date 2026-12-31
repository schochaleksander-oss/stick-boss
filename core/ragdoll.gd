class_name Ragdoll extends Node2D
## A dead stick figure: loose points joined by sticks, bouncing on the world.

const GRAVITY := 2100.0
var life := 3.5
var _p: Array[PackedVector2Array] = []
var _v: Array[PackedVector2Array] = []
var _len: Array[PackedFloat32Array] = []
var _color: Color
var _w: float
var _head: float


static func from_rig(rig: StickRig, impulse: Vector2) -> Ragdoll:
	var r := Ragdoll.new()
	r._color = rig.color
	r._w = rig.width * rig.k
	r._head = 13.0 * rig.k
	r.z_index = 5
	for chain in rig.limbs():
		var v := PackedVector2Array()
		var l := PackedFloat32Array()
		for i in chain.size():
			v.append(impulse * randf_range(0.6, 1.3) + Vector2.from_angle(randf() * TAU) * 220.0)
			if i:
				l.append(chain[i].distance_to(chain[i - 1]))
		r._p.append(chain)
		r._v.append(v)
		r._len.append(l)
	Game.world.add_child(r)
	return r


func _physics_process(delta: float) -> void:
	life -= delta
	if life <= 0.0:
		queue_free()
	var old := _p.duplicate(true)
	for c in _p.size():
		for i in _p[c].size():
			_v[c][i].y += GRAVITY * delta
			_p[c][i] += _v[c][i] * delta
	for step in 4:
		for c in _p.size():
			for i in _len[c].size():
				var d := _p[c][i + 1] - _p[c][i]
				var fix := d.normalized() * (d.length() - _len[c][i]) * 0.5
				_p[c][i] += fix
				_p[c][i + 1] -= fix
		# Chains: 0/4 arms start near the neck, 1/3 legs start at the hip, 2 is the spine.
		var hip := (_p[1][0] + _p[2][0] + _p[3][0]) / 3.0
		_p[1][0] = hip; _p[2][0] = hip; _p[3][0] = hip
		var sh := _p[2][1].lerp(hip, 0.18)
		_p[0][0] = sh; _p[4][0] = sh
	var space := get_world_2d().direct_space_state
	for c in _p.size():
		for i in _p[c].size():
			var a: Vector2 = old[c][i]
			var b := _p[c][i]
			var hit := space.intersect_ray(PhysicsRayQueryParameters2D.create(a, b + (b - a).normalized() * _w * 0.5, Combat.WORLD | Combat.ONEWAY))
			if hit and hit.normal != Vector2.ZERO:
				b = hit.position + hit.normal * _w * 0.55
				_p[c][i] = b
				var v: Vector2 = (b - a) / delta
				_v[c][i] = v.slide(hit.normal) * 0.9 - v.project(hit.normal) * 0.3
			else:
				_v[c][i] = (b - a) / delta * 0.998
			_v[c][i] = _v[c][i].limit_length(2600.0)
	queue_redraw()


func _draw() -> void:
	var c := _color.darkened(0.15)
	c.a = clampf(life * 1.5, 0.0, 1.0)
	StickRig.draw_body(self, _p, _p[2][2], _head, _w, c)
