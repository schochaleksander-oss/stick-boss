class_name Hud extends CanvasLayer
## STUB: in-fight screen: boss bar, players, intro card, pause, result.

func setup(_arena: Arena) -> void:
	pass

## info = one entry of Game.BOSSES. Stays until end_intro().
func show_intro(_info: Dictionary) -> void:
	pass

func end_intro() -> void:
	pass

func show_result(_won: bool, _time: float, _record: bool) -> void:
	pass
