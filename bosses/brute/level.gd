extends Level
## Rooftop dojo at sunset. Crates and a wooden middle ledge that Big Stick can smash.


func _build() -> void:
	sky_top = Color("3a2350")
	sky_bottom = Color("ff9a62")
	solid_color = Color("2a1d35")
	accent = Color("ffb27a")
	ambient = "petals"
	spawns = [Vector2(260, 860), Vector2(360, 860), Vector2(460, 860), Vector2(1660, 860)]
	add_solid(Rect2(90, 860, 1740, 260))
	add_solid(Rect2(60, 560, 60, 420))
	add_solid(Rect2(1800, 560, 60, 420))
	add_ledge(Rect2(230, 660, 330, 20))
	add_ledge(Rect2(1360, 660, 330, 20))
	for i in 3:
		add_breakable(Rect2(770 + i * 128, 480, 124, 30), 60)
	add_crate(Vector2(640, 830))
	add_crate(Vector2(700, 830))
	add_crate(Vector2(668, 770))
	add_crate(Vector2(1260, 830))


func _draw_back(ci: Node2D) -> void:
	ci.draw_circle(Vector2(1350, 470), 210, Color("ffd9a0", 0.25))
	ci.draw_circle(Vector2(1350, 470), 160, Color("ffe6bd"))
	for layer in 3:
		var c := sky_top.lerp(sky_bottom, 0.62 - layer * 0.2)
		var seed_x := layer * 37
		for i in 16:
			var h := 160.0 + fmod((i + seed_x) * 97.0, 230.0) + layer * -30.0
			var x := i * 140.0 - 150.0 + layer * 40.0
			var top := 900.0 - h + layer * 70.0
			ci.draw_rect(Rect2(x, top, 120, 900), c)
			# pagoda roofs
			if (i + layer) % 3 == 0:
				ci.draw_colored_polygon(PackedVector2Array([Vector2(x - 26, top), Vector2(x + 60, top - 46), Vector2(x + 146, top)]), c)
			for w in 4:
				if (i * 7 + w * 3 + layer) % 4 == 0:
					ci.draw_rect(Rect2(x + 22 + (w % 2) * 48, top + 40 + (w / 2) * 60, 22, 30), Color(1.0, 0.8, 0.45, 0.35))
	# lanterns on a string
	for i in 9:
		var x := 130.0 + i * 208.0
		var y := 250.0 + sin(i * 0.78) * 46.0 + sin(time * 1.3 + i) * 5.0
		if i < 8:
			ci.draw_line(Vector2(x, y - 26), Vector2(x + 208, 250.0 + sin((i + 1) * 0.78) * 46.0 + sin(time * 1.3 + i + 1) * 5.0 - 26), Color(0.15, 0.08, 0.15, 0.7), 3)
		ci.draw_circle(Vector2(x, y), 34, Color(1.0, 0.5, 0.25, 0.16))
		ci.draw_circle(Vector2(x, y), 20, Color(1.0, 0.42, 0.25))


func make_boss() -> Boss:
	var b: Boss = load("res://bosses/brute/boss.gd").new()
	b.position = Vector2(1400, 860)
	return b
