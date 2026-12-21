# Multiformats Knowledge Pack

A reusable, open Knowledge Pack about Multiformats (multibase, multicodec, multihash,
multiaddr, multikey): self-describing values, the multihash layout, varint rules, and
parser safety. Written as original summaries, not copied specification text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `628fcc551fc12f41c5355ac08b8d8fba29740d1ea608886e7194df53bf73d51d`
- **stateRoot:** `sha256-8a5b52cb4b5defe32da3924f75df80d761d79bca71b58e1c3f1f7fdf4b17bba8`

## Sources

| File | Topic |
| --- | --- |
| [`sources/multiformats-overview.md`](sources/multiformats-overview.md) | Self-description, multihash layout, CIDs |
| [`sources/multibase-multihash-multicodec.md`](sources/multibase-multihash-multicodec.md) | Prefixes, code table, identity hash, multikey |
| [`sources/multiformats-parsing-safety.md`](sources/multiformats-parsing-safety.md) | Bounds, canonical varints, prefix confusion |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/multiformats-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/multiformats-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "multihash" LIMIT 5`, evaluates `verification/policy.json`,
synthesizes the audit receipt the MCP server would write, then runs the portable
receipt workflow:

- `knolo receipt export <id> --audit-dir ... --policy ... --redact`
- `knolo receipt verify verification/search.receipt.json --pack verification/knowledge.v5`
- `knolo receipt cite verification/search.receipt.json --pack verification/knowledge.v5`

It also tampers with the replayed query plan and checks that verification fails.
`verification/` holds the exported bundle and the recorded reports
(`search.verify.json`, `search.cite.json`, `search.verify-tampered.json`).

## Recorded run

```json
{
  "ok": true,
  "byteSha256": "628fcc551fc12f41c5355ac08b8d8fba29740d1ea608886e7194df53bf73d51d",
  "stateRoot": "sha256-8a5b52cb4b5defe32da3924f75df80d761d79bca71b58e1c3f1f7fdf4b17bba8",
  "bundleSha256": "sha256-9ea97490def797461638cf2b9263fb5dd6c39c3ab02ebbd19372b362fdc2497c",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
