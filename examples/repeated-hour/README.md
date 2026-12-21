# Can a verified search still miss half the repeated hour?

Two intervals at a fictional mill both start at 01:00. The clock moved back an hour. How many watt-hours did meter M7 record across those two intervals?

This example gives an agent a reason to **decline an answer even after receipt verification passes**. A search with one hit produces a valid receipt but misses part of the inventory. The full search produces a second valid receipt. Only the second result has enough evidence to calculate the total.

All records are original synthetic data under Apache-2.0. The offsets are part of the exercise and refer to no real time zone or customer.

## Rebuild and run offline

Use Node 22.13+ from the repository root. Only dependency installation needs network access.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/repeated-hour/audit.mjs
```

The script writes the seven entries in [bulletin.json](./bulletin.json) to a temporary skills directory. It uses Knolo Box to build and export a V5 image, then mounts it through the workspace MCP package with the exported image pins and Box reader policy. A local in-memory MCP client calls `knolo_search` for `foldledger` with limits 1 and 8. No model or hosted service participates.

Each search creates an audit record. The CLI exports a caller-redacted bundle and replays it against the image. The script reads the recorded byte spans from the mounted objects and compares them with the returned excerpts. It also checks the committed image byte for byte, verifies the saved receipt, and recomputes the answer from its spans. Fresh IDs, times and bundle hashes can differ.

## Reconcile the readings

| Source    | Start in UTC | Decision                                             |
| --------- | ------------ | ---------------------------------------------------- |
| A1        | 04:00        | Keep 80 Wh for the first pass through 01:00.         |
| B1        | 05:00        | Discard the 55 Wh estimate superseded by revision 2. |
| B2 and B3 | 05:00        | The corrected 65 Wh and its UTC retry count once.    |
| C1        | 06:00        | This starts at 02:00 local, outside the window.      |
| D1        | 04:00        | This belongs to M8.                                  |

The result is **145 Wh**. The [reconciler](./reconcile.mjs) is specific to this bulletin. It requires the M7 inventory, explicit offsets and both expected instants. Tests also reverse the results, drop a correction, remove an offset and introduce conflicting values at the same revision.

The inventory and arithmetic are application checks. Receipt replay verifies retrieval integrity. An incorrect bulletin could still pass replay. Do not treat this toy parser as a general time-zone or billing library.

## Inspect the committed proof

Following the [receipt bundle guide](../../docs/guides/receipt-bundle.md), run these checks with the built workspace CLI (6.2.11).

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/repeated-hour/receipt.json --pack examples/repeated-hour/meter.v5
node packages/cli/bin/knolo.mjs receipt cite examples/repeated-hour/receipt.json --pack examples/repeated-hour/meter.v5
```

Verification output for the saved bundle

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_ab58b30a7ecb4fd99adf369f",
  "byteSha256": "a0debcbb015d23298f7026d66718ba565c24f0e9b678fd0f4768c9eb1c927d6e",
  "stateRoot": "sha256-3a17e838fa17de9307dcd90135028eaf4e94a1bbedb8e8693a5e54d21413d839",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

Citation output with the bundle digest and both image pins

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-d651c6c5bd2454e89de3aba69f80d3225d12909e1752468ca3a7b07715301614",
  "pack": {
    "byteSha256": "a0debcbb015d23298f7026d66718ba565c24f0e9b678fd0f4768c9eb1c927d6e",
    "stateRoot": "sha256-3a17e838fa17de9307dcd90135028eaf4e94a1bbedb8e8693a5e54d21413d839"
  }
}
```
