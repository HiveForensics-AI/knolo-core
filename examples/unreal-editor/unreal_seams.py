"""Read-only tool for an editor agent. Call inspect_selection("finish", "x")."""

import json
import math
from pathlib import Path
import re
import subprocess


def _uncertain(reason):
    return {"status": "NEED_CONTEXT", "reason": reason}


def _lookup(stage):
    # No actor names, paths, transforms or prompt text are sent to the helper.
    script = Path(__file__).resolve().with_name("rule.mjs")
    proc = subprocess.run(
        ["node", str(script), stage],
        capture_output=True,
        encoding="utf-8",
        check=True,
        timeout=15,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    return json.loads(proc.stdout)


def check_bounds(boxes, stage, axis="x"):
    """Each box holds three world-space (low, high) intervals in centimetres."""
    if (
        axis not in ("x", "y", "z")
        or not isinstance(boxes, (list, tuple))
        or len(boxes) != 2
    ):
        return _uncertain("Choose two modules and one world axis (x, y or z)")
    if not isinstance(stage, str) or not re.fullmatch("[a-z]{1,24}", stage):
        return _uncertain("Expected a short lowercase stage name")
    if any(not isinstance(box, (tuple, list)) or len(box) != 3 for box in boxes):
        return _uncertain("Expected three dimensions")
    distances = []
    for a, b in zip(*boxes):
        for pair in (a, b):
            if not isinstance(pair, (tuple, list)) or len(pair) != 2:
                return _uncertain("Invalid component bounds")
            if (
                not all(type(n) in (float, int) and math.isfinite(n) for n in pair)
                or pair[0] >= pair[1]
            ):
                return _uncertain("Invalid component bounds")
        # Positive is open space, negative is the length of the common interval.
        distances.append(max(a[0], b[0]) - min(a[1], b[1]))
    seam_mm = distances.pop("xyz".index(axis)) * 10
    if not math.isfinite(seam_mm) or max(distances) >= 0:
        return _uncertain("No shared face area on the other two axes")

    try:
        data = _lookup(stage)
        if "reason" in data:
            return _uncertain(data["reason"])
        rule, citation = data["rule"], data["citation"]
        gap, overlap = rule["gapMm"], rule["overlapMm"]
        if rule["stage"] != stage or citation["integrity"] != "record-and-replay":
            return _uncertain("Unverified stage")
        if not all(math.isfinite(n) and n >= 0 for n in (gap, overlap)):
            return _uncertain("Invalid tolerances")
    except (KeyError, TypeError, ValueError, OSError, subprocess.SubprocessError):
        return _uncertain("Could not load and replay the stage rule")

    # Subtracting 100.0 and 99.95 cm can put a nominal 0.5 mm just past its limit.
    limit = overlap if seam_mm < 0 else gap
    within = abs(seam_mm) <= limit or math.isclose(
        abs(seam_mm), limit, rel_tol=0, abs_tol=1e-9
    )
    return {
        "status": "PASS" if within else "HOLD",
        "axis": axis,
        "seamMm": seam_mm,
        "rule": rule,
        "citation": citation,
    }


def _box(component, unreal):
    rotation = component.get_world_rotation()
    angles = (rotation.roll, rotation.pitch, rotation.yaw)
    if not all(math.isfinite(a) and abs(math.remainder(a, 90)) < 1e-6 for a in angles):
        return None
    centre, extent, _ = unreal.SystemLibrary.get_component_bounds(component)
    return [
        (
            getattr(centre, axis) - getattr(extent, axis),
            getattr(centre, axis) + getattr(extent, axis),
        )
        for axis in "xyz"
    ]


def inspect_selection(stage, axis="x"):
    """Run on the Unreal Editor game thread. No writes to the selection or level."""
    import unreal

    editor = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    return inspect_actors(editor.get_selected_level_actors(), stage, axis)


def inspect_actors(actors, stage, axis="x"):
    """Explicit handles for batch tools, where UI selection may be empty."""
    import unreal

    if len(actors) != 2 or not all(
        isinstance(a, unreal.StaticMeshActor) for a in actors
    ):
        return _uncertain("Select exactly two static mesh actors")
    if actors[0] == actors[1]:
        return _uncertain("Choose two distinct actors")
    boxes = []
    for actor in actors:
        mesh = actor.static_mesh_component
        if not mesh or not mesh.static_mesh:
            return _uncertain("Missing static mesh")
        bounds = _box(mesh, unreal)
        if bounds is None:
            return _uncertain("Use axis-aligned modules")
        boxes.append(bounds)
    return check_bounds(boxes, stage, axis)
