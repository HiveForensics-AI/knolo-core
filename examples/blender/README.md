# Blender agent tool for checking delivery dimensions

A shot can say 1920 × 1080 in Blender and still render at 960 × 540. This
read-only Python tool lets a Blender agent compare the active scene to a
pinned delivery brief before queuing a render. It needs no model, network,
add-on installation or open Blender port.

## Smoke test

Use Node 20+, npm and Blender with Python 3.10+. From the repository root:

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/blender/smoke.mjs
```

Set `KNOLO_BLENDER` to the Blender executable if it is outside PATH. In PowerShell
use `$env:KNOLO_BLENDER = 'C:\path\to\blender.exe'`. The smoke runs a separate
background Blender with factory settings and auto-execution disabled. It checks
50% scale, the full-size match, non-square pixels, cropped borders, recorded
byte ranges, a rule at the excerpt limit and a wrong SHA-256. Temporary files
are removed on exit. No scene is saved or rendered.

## Connect an agent

Use [smoke.mjs](smoke.mjs) as a mount template. Set `KNOLO_MCP_CONFIG` to an
absolute, trusted JSON config with an audit directory and a pinned local
`delivery` mount. Allow only chunk query/read for `mcp:reader`. Use at least two
hits and 64 excerpt bytes. Put one visible ASCII chunk in the pack, exactly
`renderdelivery 1920x1080 square END` (replace both sizes as needed, no newline).
Set `KNOLO_NODE` to an absolute Node executable when starting Blender outside a shell.

Register this zero-argument callback on the host's Blender main thread. Use a
trusted path fixed by the host. Never take script paths or code from a model.

```python
import runpy
check_delivery = runpy.run_path("/absolute/path/to/examples/blender/preflight.py")["preflight"]
print(check_delivery())
```

The call blocks for a local MCP session with a 30-second subprocess timeout.
Only the constant search term and evidence identifiers go to Knolo. The scene
stays in Blender. The adapter verifies the mount, looks up one rule and reads
the same bytes at the same root. The local audit receipt identifies the search
excerpt. It cannot certify the brief or the output of a render.

- `MATCH` means scaled frame dimensions and pixel aspect agree.
- `MISMATCH` lists differing fields. Report these to the artist before rendering.
- `NEED_CONTEXT` means stop and check the brief, mount, cropped border or scale.
  If either scaled dimension rounds down to zero, increase the scale or frame
  size before rendering. A frame that scales to exactly 1 × 1 is valid.

This checks scene settings only. It cannot predict compositor resizes, output
codec constraints, render handlers or the contents of an encoded file.
