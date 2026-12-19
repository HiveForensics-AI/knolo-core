@tool
extends Node

@export var stream: AudioStreamWAV
@export var first_frame := 0
@export var end_frame := 0
@export_enum("warning", "ambience") var role := "warning"
@export_tool_button("Check cue in mono") var check_button: Callable = _print_result

# At 16 Mi frames even 100 * sum((L + R)^2) fits in a signed 64-bit int.
const MAX_BYTES := 64 * 1024 * 1024


func _print_result() -> void:
	print(JSON.stringify(check(), "  "))


func _integer_in_range(value: Variant, low: int, high: int) -> bool:
	if not (value is int or value is float):
		return false
	return value >= low and value <= high and value == int(value)


func check() -> Dictionary:
	if not stream or not stream.stereo or stream.format != AudioStreamWAV.FORMAT_16_BITS:
		return {"error": "Expected a stereo PCM16 AudioStreamWAV. Reimport as PCM (Uncompressed)."}
	var pcm := stream.data
	if pcm.size() > MAX_BYTES or pcm.size() % 4 != 0:
		return {"error": "Expected complete stereo frames up to 64 MiB."}
	var frames := pcm.size() >> 2
	if first_frame < 0 or first_frame >= end_frame or end_frame > frames:
		return {"error": "Use 0 <= first frame < end frame <= %d." % frames}
	if role not in ["warning", "ambience"]:
		return {"error": "Choose warning or ambience."}

	# Only the role leaves Godot. Run this blocking tool outside the game loop.
	var folder: String = get_script().resource_path.get_base_dir()
	var helper := ProjectSettings.globalize_path(folder.path_join("rules.mjs"))
	var output := []
	var node := OS.get_environment("KNOLO_NODE")
	if not node.is_empty() and not node.is_absolute_path():
		return {"error": "Set KNOLO_NODE to an absolute executable path."}
	var status := OS.execute("node" if node.is_empty() else node, [helper, role], output)
	if status != 0 or output.is_empty():
		return {"error": "No verified rule. Check Node, the Knolo build and the image pin."}
	var proof = JSON.parse_string(output[0])
	if not proof is Dictionary or not proof.get("rule") is Dictionary:
		return {"error": "Missing rule."}
	if proof.rule.get("role") != role:
		return {"error": "Missing or mismatched rule."}
	if not _integer_in_range(proof.rule.get("minPercent"), 0, 100):
		return {"error": "Invalid minimum retention."}
	if not _integer_in_range(proof.rule.get("rmsFloor"), 1, 32768):
		return {"error": "Invalid stereo RMS floor."}

	var hash := HashingContext.new()
	hash.start(HashingContext.HASH_SHA256)
	hash.update(pcm)
	return {
		"pcmSha256": hash.finish().hex_encode(),
		"mixRate": stream.mix_rate,
		"cue": _measure(pcm, first_frame, end_frame, proof.rule),
		"track": _measure(pcm, 0, frames, proof.rule),
		"evidence": proof,
	}


func _measure(pcm: PackedByteArray, first: int, end: int, rule: Dictionary) -> Dictionary:
	var stereo := 0
	var summed := 0
	for frame in range(first, end):
		var left := pcm.decode_s16(frame * 4)
		var right := pcm.decode_s16(frame * 4 + 2)
		stereo += left * left + right * right
		summed += (left + right) * (left + right)

	var floor_counts := int(rule.rmsFloor)
	var verdict := "PASS"
	if stereo < 2 * (end - first) * floor_counts * floor_counts:
		verdict = "REVIEW"
	elif 100 * summed < 2 * stereo * int(rule.minPercent):
		verdict = "LOSS"
	return {
		"first": first,
		"end": end,
		"retained": float(summed) / (2 * stereo) if stereo else null,
		"verdict": verdict,
	}
