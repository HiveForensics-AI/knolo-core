# Check a Godot cue on a mono speaker

The demo track keeps 81.94% of its energy in mono. Its 100 ms warning
vanishes. A Godot Inspector button and a headless QA tool check the same
selected frames against the team's pinned Knolo rule. A game agent can
route on the cue verdict and show the relevant listening advice.

## Run the smoke

Use the desktop Godot editor executable (tested with 4.5 and 4.7) and
Node.js 22.13+ from the repository root. Set `GODOT` to the executable path
if it isn't named `godot` on PATH. On Windows use the `_console.exe` build.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/godot-audio/smoke.mjs
```

The [smoke](smoke.mjs) generates a one-second, 8 kHz stereo WAV in a
disposable project. It runs the real engine, checks both roles, the PCM
digest, silence and invalid inputs, then edits a copy of a rule and
requires refusal. No model, API key or network is needed after setup.

## Try a selection

```sh
node examples/godot-audio/fixture.mjs examples/godot-audio/demo.wav
godot --headless --no-header --path examples/godot-audio --script res://run.gd -- res://demo.wav 800 1600 warning
```

The first command refuses to overwrite an existing file. The second prints
one JSON report and exits **2**. Substitute an absolute WAV path and your
own frame numbers. The end frame is exclusive. Each stereo frame contains
one left and one right sample.

| First | End  | Role     | Cue retained | Cue verdict | Exit |
| ----- | ---- | -------- | ------------ | ----------- | ---- |
| 800   | 1600 | warning  | 0%           | LOSS        | 2    |
| 2400  | 3200 | warning  | 37.5%        | LOSS        | 2    |
| 2400  | 3200 | ambience | 37.5%        | PASS        | 0    |
| 7200  | 8000 | warning  | silent       | REVIEW      | 3    |

Use `cue.verdict` for automation. `track` is context. A failed check exits
1 with an `error` and no verdict. `pcmSha256` identifies the decoded stereo
sample bytes. Use it with `mixRate`, the frame range and `evidence.objectId`
to compare runs without logging asset paths.

## Inspect an imported stream

Open [project.godot](project.godot), then [check.tscn](check.tscn). Select
**CheckCue**, drop `demo.wav` into **Stream**, and click **Check cue in mono**.
Read the Output panel. The scene starts at frames 800–1600. Change **Role**,
**First Frame** and **End Frame** to check another event. Set `KNOLO_NODE`
to the absolute Node executable if the editor cannot find it on PATH.

The [Inspector tool](cue_check.gd) uses the imported `AudioStreamWAV`.
This project defaults WAV compression to PCM. In an existing project choose
**PCM (Uncompressed)** and reimport a stereo, 16-bit stream. Trimming or
resampling can move the frame range. The [CLI](run.gd) calls
[AudioStreamWAV.load_from_file](https://docs.godotengine.org/en/stable/classes/class_audiostreamwav.html)
directly. It skips editor import settings. Both paths require stereo PCM16
data up to 64 MiB. The CLI also caps source files at 64 MiB. The button
blocks the editor during lookup and the full-track scan. Use the headless
command for long tracks and keep this check out of the game loop.

## What Knolo checks

Only the role is sent to the [local Node helper](rules.mjs). It builds
[two cards](rules.json) into a V5 image and connects the MCP client and
server in memory. The mount permits only chunk queries. `knolo_verify`
checks the committed SHA-256 and state root. `knolo_search` selects one
card. The helper verifies its query receipt and checks the role, object,
full byte range and excerpt before returning the rule. `evidence.lookup`
records the query, byte range, receipt digest, plan root and result root.
The helper discards the temporary receipt on exit. Its ID is for correlation
only. This summary cannot replay the receipt or certify what a player heard.

Godot measures the energy of `(L + R) / 2` relative to average channel
energy using `sum((L + R)²) / (2 × sum(L² + R²))`. A stereo RMS below
128 PCM counts needs listening review. Otherwise the demo asks for at least
50% retained for warnings and 25% for ambience. Decisions use integer sums
before rounding. These thresholds are project choices. Listen in context
for masking, bus effects and playback-device differences.
