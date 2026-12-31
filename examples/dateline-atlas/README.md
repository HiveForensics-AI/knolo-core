# The missing map notice

Can an app promise offline tiles at **178° W, 8° S**? Searching for
`TileNotice` with a limit of two returns a catalog that covers the point and
an unrelated archive. The receipt verifies. The third result, a delivery
hold, changes the answer.

This Apache-2.0 example uses three fictional notices for the same edition.
The [field guide](SKILL.md) contains the entire dataset. Each rectangle
explicitly describes coverage. Ordinary GeoJSON bounding boxes alone do not
make that promise.

## Replay the search and check the answer

From the repository root with Node 20 or newer and npm:

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/evidence-gate
node examples/dateline-atlas/verify.mjs
```

The check runs offline after installation. It rebuilds the image with
`knolo-box` in a temporary home, compares every byte with [atlas.v5](atlas.v5),
and verifies the [saved receipt](search.receipt.json). It starts the local
MCP server over stdio, exports, verifies and cites both searches, then
replays the Evidence Gate decisions. No model or map service is involved.

| Longitude, latitude | Matching notices | Decision on availability |
| ------------------- | ---------------- | ------------------------ |
| 179, −8             | Mosaic           | Supported                |
| −178, −8            | Mosaic and Hold  | Contested                |
| −174, −8            | Hold             | Refuted                  |
| 0, −8               | None             | Unknown                  |
| 155, −8             | Inlet            | Supported                |

The small rectangle from 176° E to 176° W crosses the antimeridian.
Sorting its endpoints would include Greenwich and exclude 179° E. The
checks also cover both spellings of 180°, corners and the latitude cutoffs.

## What the receipt establishes

Both the short and full searches replay. The [host](coverage.mjs) knows
this edition requires three distinct notice IDs. It refuses to decide
with two hits or with one notice repeated. This completeness rule belongs
to the example. A general search receipt cannot establish it.

For each matched notice the host points to the exact JSON line in the
retrieved excerpt. The headings include an em dash, so the byte offsets
differ from JavaScript string indexes. The host computes overlap and
assigns evidence relations. Evidence Gate checks the references and policy
and preserves disagreement. Neither step establishes real-world coverage.

## Check the saved receipt independently

Run these commands from this directory with the published CLI. Only the
two linked artifacts are needed. Redaction removes the caller but leaves
the public query visible.

```sh
npx -y @knolo/cli@6.2.11 receipt verify search.receipt.json --pack atlas.v5
npx -y @knolo/cli@6.2.11 receipt cite search.receipt.json --pack atlas.v5
```

The saved result below includes both image pins. Fresh exports get their
own receipt IDs and bundle digests.

### Verification

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_041c9e51b6cf4bc48b31e91e",
  "byteSha256": "448cbc8c9006f97436ce332b5467f04f4cc493fe28df12d2363d9233bc58b7e0",
  "stateRoot": "sha256-bae219301d5198b80349d83de2e0fe964bf21ff09f390f8da24d0e0226bd5a52",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

### Citation

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-b075951edb884e926bb2eede6be6c802f563acd84bab2d3e6d79289215d5844b",
  "pack": {
    "byteSha256": "448cbc8c9006f97436ce332b5467f04f4cc493fe28df12d2363d9233bc58b7e0",
    "stateRoot": "sha256-bae219301d5198b80349d83de2e0fe964bf21ff09f390f8da24d0e0226bd5a52"
  }
}
```
