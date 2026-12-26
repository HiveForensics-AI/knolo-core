# Did the frame disappear or did the log miss it?

An input trace includes frame 0 at a 32-bit wrap. The decoder and display
each show 4294967295 followed by 1. Should the next investigation start
at the decoder, the renderer, or the logging system?

[This pack](SKILL.md) teaches an agent to ask for one discriminating
observation. [The solver](triage.mjs) makes that choice testable. A pair
of exports differs by **one digit** in the decoder's recorder-loss count.
All frame IDs stay fixed. The same MCP query must change one answer and
leave five controls alone.

## Run from the repository root

Use Node 20+ and the workspace dependencies. After installation the demo
runs offline. It needs no camera, model, service account or existing config.

```bash
npm ci --ignore-scripts
npm run build --workspace @knolo/box
npm run build --workspace @knolo/exchange
npm run build --workspace @knolo/mcp
node examples/frame-gap/smoke.mjs frame-artifacts
```

Supply a new output directory or omit it for a temporary run. In each of
`before/` and `after/`, inspect `answers.json`, the image, policy, redacted
trail and CLI reports. To review the original recorded query independently
against the freshly rebuilt image, run these commands from the root.

```bash
node packages/cli/bin/knolo.mjs receipt verify examples/frame-gap/receipt.json --pack frame-artifacts/before/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/frame-gap/receipt.json --pack frame-artifacts/before/skills.v5
```

## Read the result

Each stage has `[run, lostTraceRecords, orderedIDs]`. Use a single
order-preserving stream with stable IDs and an independent loss counter
for this window. In ingress, decode and present order, `+` means seen,
`-` means absent between both neighbors in a complete trace, and `?`
means unknown. The answer lists all possible **last completed stages**.

| Trail                | Evidence | Possible last stage     | Next step                                 |
| -------------------- | -------- | ----------------------- | ----------------------------------------- |
| A, one lost record   | `+?-`    | ingress or decode       | Recover the decoder completion trace      |
| A, zero lost records | `+--`    | ingress                 | Inspect the handoff into decode           |
| B                    | `++-`    | decode                  | Inspect presentation                      |
| C                    | `---`    | none                    | Check upstream of ingress                 |
| D                    | `-+-`    | no consistent path      | Check identity and ordering               |
| E                    | `??-`    | none, ingress or decode | Recheck ingress in this run               |
| F                    | `??+`    | present                 | This frame reached the display checkpoint |

To apply this to another bracket, import `triage` and pass one record
shaped like a JSON block in the skill. Stop if the pipeline reorders or
reuses IDs. When several paths survive, `recheck` minimizes the worst-case
number left after one reliable yes/no observation at equal cost.

## What the smoke checks

[Box exports](../../docs/guides/pack-share-mount.md) contain only the
synthetic skill. The script removes the temporary publisher, mounts each
image by SHA-256 for a fresh receiver, runs `knolo_search("frame trail")`
over stdio and [exports, verifies and cites](../../docs/guides/receipt-bundle.md)
each receipt. It re-reads the recorded byte ranges from the image and checks
them against the six MCP excerpts before solving. The original receipt
must also replay against the first rebuild.

An independent enumerator checks 1,029 combinations (seven observer
states at each of three stages, for three targets including both wrap
boundaries). Six malformed inputs must fail. A receipt checks retrieval
integrity. The trace assumptions and the diagnosis require separate evidence.

## Recorded CLI output and image pins

[receipt.json](receipt.json) was exported with caller redaction using
CLI 6.2.11, Box 0.1.2 and MCP 0.2.4. Fresh runs get new receipt IDs and
bundle digests. Below are `verify` and `cite` for the archived bundle.

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_73c1c27bbe034ac689f00b9e",
  "byteSha256": "62007c960b94bb67c3fddce3fa4b38f7bc9cf1064a9d7a21caf31e16ec71b0bf",
  "stateRoot": "sha256-0ad76691b61feba99c399a887dd284cd76b80b8a13d75956af447fb401dff69f",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-fcf30dff6d7ff721b3c33b88893fc8c15f7acf74cb5d4958d2a113ba9915dfbd",
  "pack": {
    "byteSha256": "62007c960b94bb67c3fddce3fa4b38f7bc9cf1064a9d7a21caf31e16ec71b0bf",
    "stateRoot": "sha256-0ad76691b61feba99c399a887dd284cd76b80b8a13d75956af447fb401dff69f"
  }
}
```

For the second image the SHA-256 is
`1e2137bfe0061133bf56170a86eaf033ab98795137f08383ed303d8b767b7151`
and the state root is
`sha256-b6a1cef9897ec3ae8bd7a8de29829fe457d6907aef17172266236679b6d59c40`.

The original skill, synthetic data and example code are licensed under
[Apache-2.0](../../LICENSE).
