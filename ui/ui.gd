class_name UI
## Shared look of all menus and in-game words.

static var FONT_BIG: Font = _font(["Impact", "Haettenschweiler", "Arial Black", "sans-serif"])
static var FONT: Font = _font(["Bahnschrift", "Segoe UI", "Arial", "sans-serif"])


static func _font(names: Array) -> Font:
	var f := SystemFont.new()
	f.font_names = PackedStringArray(names)
	return f
