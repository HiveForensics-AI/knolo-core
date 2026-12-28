# Should the editor agent flag this seam?

Two 100 cm cubes sit 100.3 cm apart, centre to centre. The same 3 mm
gap is fine for the blockout and too wide for final art. An editor agent
can ask for the current rule and return a measurement, decision and citation
without sending a scene to a model.

| Example art pass | Maximum gap | Maximum overlap | Result for 3 mm gap |
| ---------------- | ----------: | --------------: | ------------------- |
| `blockout`       |        5 mm |            2 mm | `PASS`              |
| `finish`         |        1 mm |          0.5 mm | `HOLD`              |

These are fictional project rules. The callback never moves an actor or
saves a level. A hold means an artist should review the seam.

## Run without Unreal

From the repository root, use the [workspace prerequisites](../../CONTRIBUTING.md)
and Python 3.10+ with the standard library.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -B examples/unreal-editor/test_seams.py -v
```

The tests use real local MCP calls and exercise millimetre conversion,
both inclusive limits, reversed selection, missing evidence, a failed
helper, replay in the existing verifier and a changed query.

## Connect an editor agent

Enable **Python Editor Script Plugin** and **Editor Scripting Utilities**.
Launch the editor with Node on its PATH. Select two axis-aligned static
mesh actors. Try this from the editor's Python console, replacing the path.

```py
import sys
sys.path.insert(0, "/absolute/path/to/knolo-core/examples/unreal-editor")
from unreal_seams import inspect_selection
print(inspect_selection("finish", "x"))
```

Expose `inspect_selection(stage, axis)` as a read-only callback on the
editor game thread. A batch tool with actor handles can call
`inspect_actors(actors, stage, axis)` without UI selection. The helper
starts one synchronous Node process per call with a 15 second timeout.
Use it on demand and keep it out of tick handlers.

- `axis` is a world axis (`x`, `y` or `z`). Positive `seamMm` is a gap,
  negative is common interval length. The other two axes must overlap.
- `PASS` and `HOLD` include `rule` and `citation`. Quote the measured
  distance and the rule's object ID in the agent's response.
- For `NEED_CONTEXT`, surface the reason and request a corrected selection,
  axis, stage or setup. Never fall back to another pass's tolerances.

This measures the bounds of two modular pieces. Use meshes with tight,
box-shaped bounds and default bounds scale. Holes, bevels and actual
surface contact are outside this check. Quarter turns are supported.

## Reproduce the native smoke

Use a disposable blank project with the plugins enabled. The smoke creates
an unsaved map, spawns two engine cubes, checks both decisions, rejects
a duplicate actor and a rotated cube, then destroys the test actors.
Run one of these from the repository root with absolute paths as needed.

```sh
UnrealEditor-Cmd /path/Test.uproject -unattended -nullrhi -run=pythonscript -script=/path/knolo-core/examples/unreal-editor/smoke_editor.py
UnrealEditor-Cmd /path/Test.uproject -unattended -nullrhi -ExecutePythonScript=/path/knolo-core/examples/unreal-editor/smoke_editor.py
```

The first command uses explicit handles. The second also checks the
editor selection before and after the callback. Look for
`SEAM native smoke passed` in the project log. Both paths were exercised
in Unreal Engine 5.8.4 on Windows.

## Audit a rule

Only the stage label travels from the editor to [rule.mjs](rule.mjs).
The helper builds a pinned V5 image, mounts it with a read-only principal
through `@knolo/mcp` over an in-memory transport, and replays the search
receipt. It checks the full returned span against `knolo_get` and matches
the stage exactly before Python applies that rule. Temporary audit files
are removed on exit.

For portable evidence, run a fresh retrieval into a **new** directory.
The two commands should report the same receipt ID and
`record-and-replay`. A new retrieval can have its own receipt ID.

```sh
node examples/unreal-editor/rule.mjs finish seam-evidence
node examples/receipt-bundle/verify.mjs seam-evidence/receipt.json seam-evidence/seams.v5
```

The [receipt](../../docs/guides/receipt-bundle.md) covers retrieval.
The mesh geometry and the project's choice of tolerances remain separate
judgments. To adapt the example, edit `rows`, review the output of
`node examples/unreal-editor/rule.mjs --pins`, update both expected pins
and rerun the boundary tests.
