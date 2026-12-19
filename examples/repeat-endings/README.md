# Lantern Steps · one bar, two endings

What should a rehearsal assistant play after bar 3? Both cue cards come
from the same score. Both have valid receipts. Only one fits each visit.

```text
Written bars       1    2    3   [4]  [5]   6
Playback           1 →  2 →  3 →  4
                        ↑_________|
                        2 →  3  ────→  5 →  6
```

| At bar 3     | Search term | Next bar | First note |
| ------------ | ----------- | -------: | ---------- |
| First visit  | `turnback`  |        4 | F4         |
| Second visit | `homeward`  |        5 | A4         |

## Run offline

From the repository root, after `npm ci` and `npm run build`, run

```sh
node examples/repeat-endings/demo.mjs
```

The demo rebuilds the [three source files](score/) with Knolo Box in a
temporary home and exports just the files scope under Apache-2.0. It
checks [both pins](pin.json) and compares the exported bytes to
[the included image](replay/files.v5). It mounts only that files scope
over in-memory MCP. No model, account or hosted service is needed.

For each cue the demo searches, gets the matching passage, exports a
caller-redacted receipt and runs `knolo receipt verify` and `knolo receipt cite`
on the new and recorded bundles. It checks the object ID and byte range
against the retrieved text. The printed receipts are the recorded pair so
the output stays comparable across runs.

A receipt is an integrity check. It does not prove which ending to play.
The host looks up the requested occurrence in the [playback order](score/lantern.txt)
and checks the next bar and pitch against the notes. The test swaps the
two valid cues, tries a relabelled cue, changes a pitch and asks for a
nonexistent third visit. Each must be rejected. This is a small fixture
with an explicit route. It handles only this six-bar example.

```text
Bar 3, visit 1 -> bar 4 (F4). Swapped cue rejected by host.
Bar 3, visit 2 -> bar 5 (A4). Swapped cue rejected by host.
```

## Replay a saved query

```sh
dir=examples/repeat-endings/replay
node packages/cli/bin/knolo.mjs receipt verify "$dir/turnback.json" --pack "$dir/files.v5"
node packages/cli/bin/knolo.mjs receipt cite "$dir/turnback.json" --pack "$dir/files.v5"
```

[Recorded verify and cite output](verification.json) includes both
[turnback](replay/turnback.json) and [homeward](replay/homeward.json).
See the [portable receipt guide](../../docs/guides/receipt-bundle.md)
for the bundle format.

The original miniature, cue cards, example code and fixtures are licensed
under [Apache-2.0](../../LICENSE).
