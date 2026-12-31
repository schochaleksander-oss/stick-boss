class_name Fighter extends CharacterBody2D
## A player. global_position is between the feet; center() is the chest.

signal died(fighter: Fighter)

const SPEED := 440.0
const GRAVITY := 2500.0
const JUMP := 1010.0
const MAX_HP := 100.0
const PARRY_TIME := 0.2

var index := 0
var color := Color.WHITE
var input := PlayerInput.new()
var rig := StickRig.new()
var hp := MAX_HP
var lives := 3
var dead := false
var weapon := ""
var ammo := 0
var guard := 1.0  ## block strength 0..1
var blocking := false
var frozen := false  ## no control (intro, stun by boss)
var age := 0.0
var friction := 1.0  ## 0.1 on ice; set by the level
var god := false  ## tests

var _invul := 0.0
var _coyote := 0.0
var _buffer := 0.0
var _cool := 0.0
var _block_time := 0.0
var _guard_lock := 0.0
var _wall_lock := 0.0
var _stun := 0.0
var _slow := 0.0
var _burn := 0.0
var _was_floor := true
var _drop := 0.0


func _ready() -> void:
	add_to_group("players")
	collision_layer = Combat.PLAYERS
	collision_mask = Combat.WORLD | Combat.ONEWAY
	floor_snap_length = 8.0
	platform_on_leave = PLATFORM_ON_LEAVE_ADD_VELOCITY
	var c := CollisionShape2D.new()
	var s := CapsuleShape2D.new()
	s.radius = 15.0
	s.height = 88.0
	c.shape = s
	c.position.y = -44.0
	add_child(c)
	rig.color = color
	add_child(rig)


func center() -> Vector2:
	return global_position + Vector2(0, -58)


func safe(seconds: float) -> void:
	_invul = maxf(_invul, seconds)


## Slowed for a while (ice, webs, sticky things).
func slow(seconds: float) -> void:
	_slow = maxf(_slow, seconds)


func stun(seconds: float) -> void:
	_stun = maxf(_stun, seconds)


## On fire: a little damage for a while.
func burn(seconds: float) -> void:
	_burn = maxf(_burn, seconds)


func parrying(from: Vector2) -> bool:
	return blocking and _block_time < PARRY_TIME and _covers(from)


func _covers(from: Vector2) -> bool:
	return input.aim.dot((from - center()).normalized()) > -0.2


func give(id: String) -> void:
	weapon = id
	ammo = Weapons.DATA[id].ammo
	_cool = 0.12
	Sfx.play("pickup")
	Fx.text(center() + Vector2(0, -60), Weapons.DATA[id].name, Color.WHITE, 28)


func _physics_process(delta: float) -> void:
	if dead:
		return
	age += delta
	input.poll(self, delta)
	for t in ["_invul", "_coyote", "_buffer", "_cool", "_guard_lock", "_wall_lock", "_stun", "_slow", "_burn", "_drop"]:
		set(t, maxf(0.0, get(t) - delta))
	var control := not frozen and _stun <= 0.0
	_move(delta, control)
	_block(delta, control)
	if control and not blocking:
		_attack()
	if _burn > 0.0:
		hp -= 7.0 * delta
		if randf() < delta * 25.0:
			Fx.burst(center(), Color(2.4, 1.0, 0.3), 1, 120, Vector2.UP, 40, 9, 0.5, -300)
		if hp <= 0.0 and not god:
			die(Vector2(0, -300))
	rig.vel = velocity
	rig.grounded = is_on_floor()
	rig.aim = input.aim
	rig.blocking = blocking
	rig.weapon = weapon
	rig.crouch = 0.8 if input.down and control and is_on_floor() else 0.0
	rig.alpha = 0.45 if _invul > 0.4 and fmod(age, 0.16) < 0.08 else 1.0
	rig.color = color.lerp(Color(0.6, 0.85, 1.0), 0.55) if _slow > 0.0 else color
	rig.tick(delta)
	queue_redraw()


func _move(delta: float, control: bool) -> void:
	var floor_now := is_on_floor()
	var x := input.move if control else 0.0
	var top := SPEED * (0.5 if _slow > 0.0 else 1.0) * (0.55 if blocking else 1.0)
	if _wall_lock <= 0.0:
		var rate := (5200.0 if x != 0.0 else 4200.0) * friction if floor_now else (3000.0 if x != 0.0 else 700.0)
		if absf(velocity.x) > top and signf(velocity.x) == signf(x):
			rate *= 0.3  # keep the speed of knock-backs and wall jumps
		velocity.x = move_toward(velocity.x, x * top, rate * delta)
	if floor_now:
		_coyote = 0.1
	if control and input.jump_pressed:
		_buffer = 0.12
	var wall := 0
	if not floor_now and is_on_wall_only():
		wall = int(-signf(get_wall_normal().x))
	rig.wall = wall if wall != 0 and x == wall and velocity.y > -100.0 else 0
	if _buffer > 0.0 and input.down and floor_now and _on_oneway():
		_buffer = 0.0
		_drop = 0.2
		position.y += 4.0
	elif _buffer > 0.0 and _coyote > 0.0:
		_jump(-JUMP)
		Fx.smoke(global_position, Color(1, 1, 1, 0.3), 3, 12, 80)
	elif _buffer > 0.0 and wall != 0:
		_jump(-JUMP * 0.94)
		velocity.x = -wall * 600.0
		_wall_lock = 0.14
		Fx.smoke(global_position + Vector2(wall * 15, -30), Color(1, 1, 1, 0.3), 3, 12, 80)
	if velocity.y < 0.0 and not input.jump and _stun <= 0.0:
		velocity.y += GRAVITY * 1.1 * delta  # short hop
	velocity.y = minf(velocity.y + GRAVITY * delta * (1.5 if input.down and control else 1.0), 1500.0)
	if rig.wall != 0:
		velocity.y = minf(velocity.y, 220.0)
	set_collision_mask_value(5, _drop <= 0.0)
	var fall := velocity.y
	move_and_slide()
	for i in get_slide_collision_count():
		var hit := get_slide_collision(i)
		if hit.get_collider() is RigidBody2D:
			hit.get_collider().apply_central_impulse(-hit.get_normal() * 60.0)
	if is_on_floor() and not _was_floor:
		if fall > 500.0:
			Fx.smoke(global_position, Color(1, 1, 1, 0.3), 4, 12, 110)
			Sfx.play("land", 0.6)
		rig.push(Vector2(0, minf(fall * 0.35, 380.0)))
	_was_floor = is_on_floor()


func _jump(speed: float) -> void:
	velocity.y = speed
	_buffer = 0.0
	_coyote = 0.0
	Sfx.play("jump", 0.6)


func _on_oneway() -> bool:
	for i in get_slide_collision_count():
		var b := get_slide_collision(i).get_collider() as CollisionObject2D
		if b and b.collision_layer & Combat.ONEWAY:
			return true
	return false


func _block(delta: float, control: bool) -> void:
	var want := control and input.block and guard > 0.0 and _guard_lock <= 0.0
	if want and not blocking:
		_block_time = 0.0
		Sfx.play("block", 0.4, 1.4)
	blocking = want
	if blocking:
		_block_time += delta
		guard -= delta * 0.4
		if guard <= 0.0:
			_break_guard()
	elif _guard_lock <= 0.0:
		guard = minf(1.0, guard + delta * 0.7)


func _break_guard() -> void:
	guard = 0.0
	_guard_lock = 1.2
	blocking = false
	Fx.text(center() + Vector2(0, -50), "GUARD BREAK", Color(1.5, 0.5, 0.4), 30)


func _attack() -> void:
	if input.throw_pressed and weapon != "":
		throw_weapon()
		return
	if weapon == "":
		if input.attack_pressed and _cool <= 0.0:
			_cool = 0.2
			rig.punch(input.aim)
			velocity += input.aim * Vector2(170, 60)
			Sfx.play("swing", 0.5)
			var at := center() + input.aim * 38.0
			if Combat.hit_circle(at, 34.0, 9.0, 420.0, "player", center()) > 0:
				Fx.flash(at + input.aim * 12.0, 24.0)
				Fx.hitstop(0.035)
				Sfx.play("punch")
		return
	var w: Dictionary = Weapons.DATA[weapon]
	if ammo <= 0:
		if input.attack_pressed:
			throw_weapon()
		return
	if _cool > 0.0 or not (input.attack if w.get("auto", false) else input.attack_pressed):
		return
	_cool = w.rate
	ammo -= 1
	if w.kind == "melee":
		rig.swing(minf(w.rate * 0.8, 0.22))
		velocity += input.aim * Vector2(1, 0.4) * w.get("lunge", 200.0)
	else:
		rig.recoil(w.get("recoil", 0.4))
		velocity -= input.aim * w.get("kick", 60.0)
	Weapons.use(weapon, center(), input.aim, "player", self)
	if ammo <= 0:
		Sfx.play("empty", 0.7)


func throw_weapon() -> void:
	var p := WeaponPickup.spawn(weapon, center() + input.aim * 30.0, ammo)
	p.throw(input.aim * 1500.0 + velocity * 0.4)
	rig.punch(input.aim)
	weapon = ""
	_cool = 0.15
	Sfx.play("throw")


func take_hit(dmg: float, knock: Vector2, from: Vector2) -> bool:
	if dead or _invul > 0.0:
		return false
	if blocking and _covers(from):
		if _block_time < PARRY_TIME:
			Fx.text(center() + Vector2(0, -50), "PARRY", Color(1.2, 1.8, 2.2), 34)
			Fx.ring(center() + input.aim * 24.0, 70, Color(1.2, 1.9, 2.4), 0.25)
			Fx.hitstop(0.06)
			Sfx.play("parry")
			guard = 1.0
			_invul = 0.3
			return false
		guard -= dmg / 60.0
		velocity += knock * 0.35
		rig.push(knock * 0.3)
		Fx.burst(center() + input.aim * 24.0, Color(1.3, 1.6, 2.0), 6, 300)
		Sfx.play("block")
		_invul = 0.15
		if guard <= 0.0:
			_break_guard()
		return false
	if god:
		dmg = 0.0
	hp -= dmg
	velocity = velocity * 0.3 + knock
	rig.push(knock * 0.6)
	rig.flash = 1.0
	_invul = 0.35
	_stun = maxf(_stun, 0.12)
	Fx.burst(center(), color, 12, 450, knock.normalized(), 50, 9)
	Fx.shake(4.0 + dmg * 0.3)
	Fx.hitstop(0.04)
	Sfx.play("hurt")
	if hp <= 0.0:
		die(knock)
	return true


## Death by the level (lava, pit): ignores blocking and safe time.
func die(knock := Vector2(0, -600)) -> void:
	if dead:
		return
	dead = true
	hp = 0.0
	lives -= 1
	blocking = false
	if weapon != "":
		WeaponPickup.spawn(weapon, center(), ammo).linear_velocity = knock * 0.5
		weapon = ""
	Ragdoll.from_rig(rig, knock.limit_length(1200.0))
	Fx.burst(center(), color, 30, 700, Vector2.UP, 180, 12, 0.8)
	Fx.shake(16)
	Fx.slowmo(0.25)
	Sfx.play("ko")
	hide()
	rig.hide()
	set_deferred("collision_layer", 0)
	died.emit(self)


func respawn(at: Vector2) -> void:
	global_position = at
	velocity = Vector2.ZERO
	hp = MAX_HP
	guard = 1.0
	_burn = 0.0
	_slow = 0.0
	_stun = 0.0
	dead = false
	collision_layer = Combat.PLAYERS
	show()
	rig.show()
	safe(2.0)
	Fx.ring(center(), 120, color)
	Sfx.play("teleport", 0.6)


func _draw() -> void:
	if blocking:
		var c := Color(1.2, 1.7, 2.2, 0.35 + guard * 0.6) if _block_time > PARRY_TIME else Color(2.2, 2.4, 2.6)
		var a := input.aim.angle()
		draw_arc(Vector2(0, -56), 42.0, a - 0.9, a + 0.9, 20, c, 6.0)
