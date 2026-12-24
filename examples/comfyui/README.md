# Knolo prompt excerpts in ComfyUI

Use one local style library across workflows. **Knolo · Prompt Excerpt**
returns two strings. Connect `excerpt` to a text input such as CLIP Text
Encode, and send `citation_json` to Preview as Text to inspect the source.
The [example graph](prompt-api.json) previews both strings without loading a
checkpoint or generating an image.

For example, `paper lantern` retrieves “Paper lantern, warm amber light,
thin ribs, hand-cut paper silhouettes.” The citation identifies the mount,
object, state root, byte range and local query receipt. The receipt covers
the selected excerpt. Downstream prompt edits and renders are outside it.

## Try it without ComfyUI

From the repository root with Node.js 20+, npm and Python 3.10+ on PATH:

```sh
npm ci --ignore-scripts --workspace @knolo/core --workspace @knolo/tools
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
python examples/comfyui/smoke.py -v
```

The smoke test imports the actual node mapping, builds a temporary V5
image, looks up an English phrase and a quoted Chinese term, and checks
the citation against the audit record. It also checks a bad pin, an
unauthorized agent, ambiguity, a partial match, OR and a miss. No model,
server, Python packages or API keys are required.

## Run the graph

1. Build the two workspaces above. Link the **knolo_prompt** directory
   into your ComfyUI `custom_nodes` directory. Keep the checkout in place so
   the bridge can resolve the built workspace packages.
2. Set `KNOLO_COMFY_CONFIG` in the environment used to launch ComfyUI.
   The fixture command below prints the absolute path to a new temporary
   config. Keep its directory while running the example.
3. Start ComfyUI from that environment. Add **Knolo · Prompt Excerpt**
   under `conditioning/knolo` and connect a **Preview as Text** node to each
   output. Alternatively, submit [prompt-api.json](prompt-api.json) as the
   `prompt` field of a local ComfyUI `POST /prompt` request.
4. Queue the graph twice. The excerpt should stay the same and the
   `receiptId` should change. Try `paper` to see the ambiguity error or
   `paper crane` to select the other style.

On macOS or Linux, from the repository root, with `COMFYUI` pointing
to the directory containing `custom_nodes`:

```sh
ln -s "$PWD/examples/comfyui/knolo_prompt" "$COMFYUI/custom_nodes/knolo_prompt"
export KNOLO_COMFY_CONFIG="$(node examples/comfyui/prepare-fixture.mjs)"
```

On Windows in PowerShell, set `$ComfyUI` to that directory first:

```powershell
New-Item -ItemType Junction -Path "$ComfyUI\custom_nodes\knolo_prompt" -Target (Resolve-Path examples/comfyui/knolo_prompt).Path
$env:KNOLO_COMFY_CONFIG = node examples/comfyui/prepare-fixture.mjs
```

## Use your own references

Use a trusted [@knolo/tools](../../packages/knolo-tools/README.md)
configuration with one pinned mount, absolute paths, an audit directory
and room for at least two hits. Include `comfyui` in `agents` and allow the
mount's principal to query chunks. Give each style a distinctive phrase.
Keep chunks short because the excerpt starts at byte zero and is capped
by `maxExcerptBytes` (default 1,600).

The workflow supplies only the query, via stdin. Each execution starts
a local Node.js process, checks the pin and policy, searches for up to
two hits and replays the selected receipt before emitting either output.
Only a single `all` match passes, using Knolo's normal term filtering.
The node bypasses ComfyUI's result cache so a changed mount is rechecked.
This suits small reference packs. Every user who can queue the node can
query this mount as the same agent. Use shareable references and keep
the audit directory private, as it records queries.
