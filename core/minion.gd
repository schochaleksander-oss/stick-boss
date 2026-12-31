class_name Minion extends CharacterBody2D
## Small helper enemy. Override _physics_process (call super) and _draw.

var hp := 20.0
var color := Color.RED
var contact := 10.0  ## damage on touch
var contact_radius := 24.0
var flash := 0.0
var life := 25.0
var gravity := 2200.0


func _init() -> void:
	collision_layer = Combat.ENEMIES
	collision_mask = Combat.WORLD | Combat.ONEWAY
	add_to_group("enemies")
	z_index = 4


func _physics_process(delta: float) -> void:
	life -= delta
	flash = move_toward(flash, 0.0, delta * 8.0)
	if life <= 0.0 or position.y > 1300.0:
		kill()
		return
	velocity.y += gravity * delta
	move_and_slide()
	if contact > 0.0:
		Combat.hit_circle(global_position, contact_radius, contact, 500.0, "enemy")
	queue_redraw()


func take_hit(dmg: float, knock: Vector2, _from: Vector2) -> bool:
	if hp <= 0.0:
		return false
	hp -= dmg
	flash = 1.0
	velocity += knock * 0.8
	Sfx.play("hit", 0.6)
	if hp <= 0.0:
		kill()
	return true


func kill() -> void:
	if is_queued_for_deletion():
		return
	hp = 0.0
	Fx.burst(global_position, color, 14, 420, Vector2.UP, 180, 9)
	queue_free()
