extends Node
## Autoload "Sfx": plays res://audio/<name>.wav. A name without a file is silent.

var _cache := {}
var _pool: Array[AudioStreamPlayer] = []
var _next := 0
var _music := AudioStreamPlayer.new()
var _music_name := ""
var _last := {}


func _ready() -> void:
	process_mode = PROCESS_MODE_ALWAYS
	for i in 24:
		var p := AudioStreamPlayer.new()
		add_child(p)
		_pool.append(p)
	add_child(_music)


func play(sound: String, volume := 1.0, pitch := 1.0, vary := 0.08) -> void:
	var now := Time.get_ticks_msec()
	if now - int(_last.get(sound, -100)) < 25:  # many hits in one frame would only get loud
		return
	_last[sound] = now
	var s := _find(sound)
	if s == null:
		return
	var p := _pool[_next]
	_next = (_next + 1) % _pool.size()
	p.stream = s
	p.volume_linear = volume * Game.volume_sfx
	p.pitch_scale = maxf(0.05, pitch * randf_range(1.0 - vary, 1.0 + vary))
	p.play()


func music(track: String) -> void:
	if track == _music_name:
		return
	_music_name = track
	var s := _find("music_" + track) as AudioStreamWAV
	if s:
		s.loop_mode = AudioStreamWAV.LOOP_FORWARD
		s.loop_end = int(s.get_length() * s.mix_rate)
	_music.stream = s
	if s:
		_music.play()


func _process(_d: float) -> void:
	_music.volume_linear = Game.volume_music


func _find(sound: String) -> AudioStream:
	if not _cache.has(sound):
		var path := "res://audio/%s.wav" % sound
		_cache[sound] = load(path) if ResourceLoader.exists(path) else null
	return _cache[sound]
