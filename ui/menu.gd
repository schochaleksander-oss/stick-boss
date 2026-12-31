extends Control
## STUB: title, join screen, boss pick, settings.

func _ready() -> void:
	Game.start_fight.call_deferred(0)
