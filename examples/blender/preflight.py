"""Read-only tool for a Blender agent. Run on Blender's main thread."""
import json
import os
from pathlib import Path
import subprocess

import bpy


def load_delivery():
    adapter = Path(__file__).resolve().with_name("delivery.mjs")
    result = subprocess.run(
        [os.environ.get("KNOLO_NODE", "node"), str(adapter)],
        check=True, capture_output=True, timeout=30,
    )
    return json.loads(result.stdout)


def compare(render, delivery):
    scale = render.resolution_percentage
    actual = {
        "width": render.resolution_x * scale // 100,
        "height": render.resolution_y * scale // 100,
        "square": render.pixel_aspect_x == render.pixel_aspect_y,
    }
    if actual["width"] < 1 or actual["height"] < 1:
        return {"status": "NEED_CONTEXT", "reason": "scaled dimension below one pixel"}
    expected = {key: delivery[key] for key in actual}
    differences = [key for key in actual if actual[key] != expected[key]]
    if render.use_border and render.use_crop_to_border:
        return {"status": "NEED_CONTEXT", "reason": "cropped border"}
    return {
        "status": "MISMATCH" if differences else "MATCH",
        "actual": actual, "expected": expected, "differences": differences,
        "source": delivery["source"],
    }


def preflight():
    try:
        delivery = load_delivery()
    except (OSError, subprocess.SubprocessError, ValueError):
        return {"status": "NEED_CONTEXT", "reason": "delivery unavailable"}
    return compare(bpy.context.scene.render, delivery)


if __name__ == "__main__":
    print("KNOLO_RESULT " + json.dumps(preflight()))
