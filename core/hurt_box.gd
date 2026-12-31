class_name HurtBox extends Area2D
## A part of a boss that can be hit; may also hurt players that touch it.

var boss: Node  ## gets take_hit
var mult := 1.0  ## damage factor, e.g. 2.0 for a weak spot
var contact := 0.0  ## damage to players on touch (0 = none)
var contact_knock := 700.0


func _init(shape: Shape2D = null, owner_boss: Node = null) -> void:
	boss = owner_boss
	collision_layer = Combat.ENEMIES
	collision_mask = Combat.PLAYERS
	if shape:
		var c := CollisionShape2D.new()
		c.shape = shape
		add_child(c)


func take_hit(dmg: float, knock: Vector2, from: Vector2) -> bool:
	return is_instance_valid(boss) and boss.take_hit(dmg * mult, knock, from)


func _physics_process(_d: float) -> void:
	if contact <= 0.0:
		return
	for b in get_overlapping_bodies():
		if b is Fighter:
			var away: Vector2 = (b.center() - global_position).normalized()
			b.take_hit(contact, Vector2(away.x, minf(away.y, -0.4)) * contact_knock, global_position)
