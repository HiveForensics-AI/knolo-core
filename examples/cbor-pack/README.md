# CBOR Knowledge Pack

A reusable, open Knowledge Pack about CBOR (RFC 8949): the data model, deterministic
encoding, and parser limits. Written as original summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `5842239df0f3cec8968c3dd982807c5fb0724d5ba47b7c815c814a714cb704d3`
- **stateRoot:** `sha256-8c92b43fa777f30b9ed1d69b13f0fed87809dfd10591f556a1ab4ecdb6cdef70`

## Sources

| File | Topic |
| --- | --- |
| [`sources/cbor-data-model.md`](sources/cbor-data-model.md) | Major types, heads, items, well-formedness |
| [`sources/cbor-deterministic-encoding.md`](sources/cbor-deterministic-encoding.md) | Preferred serialization, map key order, duplicate keys |
| [`sources/cbor-limits-and-safety.md`](sources/cbor-limits-and-safety.md) | Depth, item count, tags, NaN, checklist |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/cbor-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/cbor-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "deterministic" LIMIT 5`, evaluates `verification/policy.json`,
synthesizes the audit receipt the MCP server would write, then runs the portable
receipt workflow:

- `knolo receipt export <id> --audit-dir ... --policy ... --redact`
- `knolo receipt verify verification/search.receipt.json --pack verification/knowledge.v5`
- `knolo receipt cite verification/search.receipt.json --pack verification/knowledge.v5`

It also tampers with the replayed query plan and checks that verification fails.
`verification/` holds the exported bundle and the recorded reports.

## Recorded output

`knolo receipt verify` (`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_8949c0de0000000000000001",
  "byteSha256": "5842239df0f3cec8968c3dd982807c5fb0724d5ba47b7c815c814a714cb704d3",
  "stateRoot": "sha256-8c92b43fa777f30b9ed1d69b13f0fed87809dfd10591f556a1ab4ecdb6cdef70",
  "principal": "mcp:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` (`verification/search.cite.json`):

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-382f153eb4d47a721b8cac487a0b0f3bc71e15352f70775ed5dbb73bab8f50f4",
  "pack": {
    "byteSha256": "5842239df0f3cec8968c3dd982807c5fb0724d5ba47b7c815c814a714cb704d3",
    "stateRoot": "sha256-8c92b43fa777f30b9ed1d69b13f0fed87809dfd10591f556a1ab4ecdb6cdef70"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
