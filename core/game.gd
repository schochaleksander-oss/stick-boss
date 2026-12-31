extends Node
## Autoload "Game": boss list, who plays, save file, scene changes.

const SAVE := "user://save.cfg"
const COLORS: Array[Color] = [Color("ffb52e"), Color("3fa9ff"), Color("ff4b5c"), Color("4fe07a")]
const BOSSES: Array[Dictionary] = [
	{id = "brute", title = "BIG STICK", subtitle = "He skipped every leg day but one", color = Color("e8483f"), music = "fight1"},
	{id = "snake", title = "KING NOODLE", subtitle = "Longer than your patience", color = Color("6bd13c"), music = "fight1"},
	{id = "spider", title = "MAMA LONGLEGS", subtitle = "Meet the kids", color = Color("a45be0"), music = "fight2"},
	{id = "yeti", title = "SNOW PROBLEM", subtitle = "Cold hands, colder heart", color = Color("7fd6ff"), music = "fight2"},
	{id = "golem", title = "HOT ROCK", subtitle = "The floor is him", color = Color("ff7a1f"), music = "fight3"},
	{id = "gunship", title = "AIR BILL", subtitle = "No refunds on this train", color = Color("8fa3b8"), music = "fight3"},
	{id = "eye", title = "SIR LASER", subtitle = "He saw that", color = Color("ff3f8e"), music = "fight4"},
	{id = "god", title = "STICK GOD", subtitle = "He drew you", color = Color("f4f1ff"), music = "final"},
]

## One entry per player: {device: int (-1 = keyboard and mouse, 0.. = pad), color: Color}
var players: Array[Dictionary] = [{device = -1, color = COLORS[0]}]
var boss_index := 0
var unlocked := 1  ## how many bosses are open
var best := {}  ## boss id -> best time in seconds
var volume_sfx := 0.8
var volume_music := 0.6
var shake := 1.0
## The running level. Projectiles, effects and pickups are added here.
var world: Node2D

var _fade := ColorRect.new()
var _busy := false


func _ready() -> void:
	process_mode = PROCESS_MODE_ALWAYS
	var cfg := ConfigFile.new()
	if cfg.load(SAVE) == OK:
		unlocked = clampi(int(cfg.get_value("p", "unlocked", 1)), 1, BOSSES.size())
		best = cfg.get_value("p", "best", {})
		volume_sfx = cfg.get_value("s", "sfx", volume_sfx)
		volume_music = cfg.get_value("s", "music", volume_music)
		shake = cfg.get_value("s", "shake", shake)
	var layer := CanvasLayer.new()
	layer.layer = 100
	add_child(layer)
	_fade.color = Color(0.05, 0.05, 0.08, 0)
	_fade.set_anchors_preset(Control.PRESET_FULL_RECT)
	_fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_fade)


func save() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("p", "unlocked", unlocked)
	cfg.set_value("p", "best", best)
	cfg.set_value("s", "sfx", volume_sfx)
	cfg.set_value("s", "music", volume_music)
	cfg.set_value("s", "shake", shake)
	cfg.save(SAVE)


func start_fight(index: int) -> void:
	boss_index = clampi(index, 0, BOSSES.size() - 1)
	goto("res://core/arena.tscn")


func goto(scene: String) -> void:
	if _busy:
		return
	_busy = true
	var t := create_tween().set_ignore_time_scale()
	t.tween_property(_fade, "color:a", 1.0, 0.2)
	await t.finished
	get_tree().paused = false
	Engine.time_scale = 1.0
	get_tree().change_scene_to_file(scene)
	_busy = false
	create_tween().set_ignore_time_scale().tween_property(_fade, "color:a", 0.0, 0.25)


## Called by the arena when the boss is dead. True if the time is a new best.
func boss_beaten(time: float) -> bool:
	var id: String = BOSSES[boss_index].id
	var record: bool = not best.has(id) or time < best[id]
	if record:
		best[id] = time
	unlocked = maxi(unlocked, mini(boss_index + 2, BOSSES.size()))
	save()
	return record
