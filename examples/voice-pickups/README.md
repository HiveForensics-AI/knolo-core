# Voice pickups across edits

Which lines need another recording session? In the [sample cuts](cuts.json), the
keeper speaks from outside the frame. The camera moves to a passenger during
one line. A different performer takes over another line. Only the second change
calls for a pickup.

The editor compares the approved and revised cue lists locally by stable ID.
It asks a mounted [handbook](handbook.md) which queue handles each change.
The handoff contains a portable receipt for each distinct rule applied. A sound
supervisor can replay a lookup without access to the script or a model.

## Run from a checkout

Use Node 20 or newer. From the repository root after installing dependencies,
build Box and MCP, run the smoke test, and choose a **new** output directory.

```sh
npm run build --workspace @knolo/box --workspace @knolo/mcp
node --test examples/voice-pickups/smoke.mjs
node examples/voice-pickups/run.mjs review pickups-out
node examples/voice-pickups/run.mjs replay pickups-out/evidence VXROLE
```

The last two commands work offline. The smoke test builds the pack from its
single source file, starts the MCP client and server in memory, exercises the
CLI receipt workflow and checks that the saved evidence omits script data.
It also substitutes a valid receipt for a different rule and expects replay
to report the mismatch.

### Reading the sample sheet

| Cue        | Change in this cut                                  | Rule    | Queue     |
| ---------- | --------------------------------------------------- | ------- | --------- |
| C002       | Row and visible cast changed                        | VXKEEP  | retain    |
| C001       | In point moved by 100 ms                            | VXMOVE  | relocate  |
| C003       | Line rewritten                                      | VXWORDS | record    |
| C004       | Same words, different performer                     | VXROLE  | record    |
| C005       | Slot shrank by 650 ms                               | VXFIT   | fit-check |
| C006       | Performer is missing                                | VXCAST  | clarify   |
| C008, C009 | New narration and a new line that repeats old words | VXNEW   | record    |
| C007       | Removed                                             | VXCUT   | set-aside |

This gives nine cue decisions and eight lookups. The queues come from the
retrieved rule text. The local comparison decides which rule to look up.

### Bring two cuts

```sh
node examples/voice-pickups/run.mjs review new-session ./my-cuts.json
```

Provide UTF-8 JSON with two arrays, `approved` and `revised`. Each cue has a
stable `id` (C followed by 3 to 8 digits), `track` (`line`, `narration` or
`silent`), nonnegative integer `startMs` and positive integer `durationMs`.
Use unique IDs within each cut and never recycle an ID for an unrelated line.
Use a consistent language tag across cuts. A different tag requests a new take.

For speech, include `performer`, `language` and `text` strings. Add a `role`
for a character. Leave it out for narration. Use `direction` for optional
delivery notes. Omit the performer, words and role on silent shots. Fields
such as `visible` do not determine who speaks. Strings are compared exactly,
including punctuation. Fill in missing assignments before relying on the
recording list.

When several things change, read the [rules](handbook.md) in this order.
First resolve missing or conflicting casting data. Then handle new or retired
speech. For continuing lines, check assignment, performance, slot length and
start time in turn. Each ID goes to one queue. The tool does not play audio,
judge the fit of the take or change any recording.

### What to share

Keep the original cuts and `sheet.json` local. The sheet maps opaque cue IDs
to rules and queues. The `evidence` directory contains just `handbook.v5` and
one redacted query bundle per rule used. Even without cue IDs, a reviewer can
see which kinds of changes occurred and when the lookups ran.

Box sees only a temporary copy of the handbook. Memory, transcripts and skills
have empty roots. The MCP calls contain rule IDs. The runner checks the pin,
the object returned by the verified query, and the rule heading before reading
its queue. Receipts establish which rule was retrieved. Confirming what changed
in the cut or approving a recording still requires the editor.

## Replay the checked-in example

The Apache-2.0 [image](handbook.v5) and [redacted example](VXROLE.receipt.json)
can be checked without rebuilding or opening either cut.

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/voice-pickups/VXROLE.receipt.json --pack examples/voice-pickups/handbook.v5
node packages/cli/bin/knolo.mjs receipt cite examples/voice-pickups/VXROLE.receipt.json --pack examples/voice-pickups/handbook.v5
```

The checked-in receipt produced the following fields. A fresh review retains
the image pin, but generates new query records and citation digests.

```json
{
  "sha256": "9d81bfbb8b172278144eeadc8711537ec9a43f8872b0134de75aca74392e76f7",
  "stateRoot": "sha256-22fe9f5ea6dc3941a83c0c6bd727d9cbd6fddd1dd265132268495cbb55378d17",
  "verify": {
    "ok": true,
    "redactedCaller": true,
    "integrity": "record-and-replay",
    "decision": "allow"
  },
  "cite": {
    "version": "knolo-verified-answer-v1",
    "bundleSha256": "sha256-3e69891c0e08274581790277859d547882ee017ab90a1a1901443a35ccbadf4f"
  }
}
```

See the [portable receipt guide](../../docs/guides/receipt-bundle.md) for the
bundle format and redaction details. This example, its fictional dialogue and
its original handbook are under the repository's [Apache-2.0 license](../../LICENSE).
