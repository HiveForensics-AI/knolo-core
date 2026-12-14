"""Exercise only the disposable factory scene started by smoke.mjs."""
import json
from pathlib import Path
import runpy

import bpy

tool = runpy.run_path(str(Path(__file__).with_name("preflight.py")))
render = bpy.context.scene.render
render.resolution_x, render.resolution_y = 1920, 1080
render.resolution_percentage = 50
render.pixel_aspect_x = render.pixel_aspect_y = 1
render.use_border = False
first = tool["preflight"]()
assert first["status"] == "MISMATCH", first
assert first["actual"] == {"width": 960, "height": 540, "square": True}
assert first["differences"] == ["width", "height"]
assert render.resolution_percentage == 50

render.resolution_percentage = 100
second = tool["preflight"]()
assert second["status"] == "MATCH", second
render.pixel_aspect_x = 2
assert tool["preflight"]()["differences"] == ["square"]
render.use_border = render.use_crop_to_border = True
assert tool["preflight"]()["status"] == "NEED_CONTEXT"
print("KNOLO_RESULT " + json.dumps(second))
