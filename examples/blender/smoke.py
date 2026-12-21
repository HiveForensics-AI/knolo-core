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

# Blender rejects a zero-sized result. A true one-pixel frame is valid.
render.use_border = render.use_crop_to_border = False
render.pixel_aspect_x = render.pixel_aspect_y = 1
render.resolution_percentage = 1
tiny = {"width": 1, "height": 1, "square": True, "source": second["source"]}
for width, height in [(4, 4), (99, 199), (199, 99)]:
    render.resolution_x, render.resolution_y = width, height
    refused = tool["compare"](render, tiny)
    assert refused["status"] == "NEED_CONTEXT" and "actual" not in refused, refused
render.resolution_x = render.resolution_y = 100
assert tool["compare"](render, tiny)["status"] == "MATCH"
print("KNOLO_RESULT " + json.dumps(second))
