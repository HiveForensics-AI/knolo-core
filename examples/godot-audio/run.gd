extends SceneTree

const CueCheck = preload("res://cue_check.gd")


func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 4 or not _is_frame(args[1]) or not _is_frame(args[2]):
		print(JSON.stringify({"error": "Expected WAV FIRST END warning|ambience."}))
		quit(1)
		return
	var file := FileAccess.open(args[0], FileAccess.READ)
	if not file or file.get_length() > CueCheck.MAX_BYTES:
		print(JSON.stringify({"error": "Expected a readable WAV up to 64 MiB."}))
		quit(1)
		return
	file.close()
	var tool := CueCheck.new()
	tool.stream = AudioStreamWAV.load_from_file(args[0])
	tool.first_frame = args[1].to_int()
	tool.end_frame = args[2].to_int()
	tool.role = args[3]
	var report := tool.check()
	tool.free()
	print(JSON.stringify(report))
	if report.has("error"):
		quit(1)
	else:
		quit({"PASS": 0, "LOSS": 2, "REVIEW": 3}[report.cue.verdict])


func _is_frame(value: String) -> bool:
	return value.length() <= 9 and value.is_valid_int()
