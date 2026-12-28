"""Optional native smoke. Run unattended in a blank project only."""

import json
from pathlib import Path
import sys

import unreal

cmd = unreal.SystemLibrary.get_command_line().lower()
batch = "-run=pythonscript" in cmd
if "-unattended" not in cmd or not (batch or "-executepythonscript=" in cmd):
    raise RuntimeError("Use a separate unattended process, not an open level")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from unreal_seams import inspect_actors, inspect_selection

world = unreal.EditorLoadingAndSavingUtils.new_blank_map(False)
assert world
editor = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
cube = unreal.load_asset("/Engine/BasicShapes/Cube.Cube")
assert cube
actors = []
try:
    for x in (0.0, 100.3):
        actor = editor.spawn_actor_from_class(
            unreal.StaticMeshActor, unreal.Vector(x, 0, 0)
        )
        assert actor
        actors.append(actor)
        actor.static_mesh_component.set_mobility(unreal.ComponentMobility.MOVABLE)
        actor.static_mesh_component.set_static_mesh(cube)
    if not batch:
        editor.set_selected_level_actors(actors)
        assert len(editor.get_selected_level_actors()) == 2
    for stage, expected in (("blockout", "PASS"), ("finish", "HOLD")):
        report = inspect_actors(actors, stage) if batch else inspect_selection(stage)
        unreal.log("SEAM " + json.dumps(report, sort_keys=True))
        assert report["status"] == expected and abs(report["seamMm"] - 3) < 0.001
    if not batch:
        assert set(editor.get_selected_level_actors()) == set(actors)
    assert inspect_actors([actors[0]] * 2, "finish")["status"] == "NEED_CONTEXT"
    actors[1].set_actor_rotation(unreal.Rotator(yaw=25), False)
    assert inspect_actors(actors, "finish")["status"] == "NEED_CONTEXT"
    unreal.log("SEAM native smoke passed")
finally:
    for actor in actors:
        editor.destroy_actor(actor)
