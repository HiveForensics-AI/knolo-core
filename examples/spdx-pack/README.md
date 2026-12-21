# SPDX Knowledge Pack

A reusable, open Knowledge Pack about SPDX license expressions and SPDX documents
(3.0): the expression grammar and operators, the document/element model for SBOMs,
and how to consume an SPDX document without trusting it blindly. Written as original
summaries, not copied specification text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `ba8c2275336ec9819bdb7468f37a3d606cf088c49fa1a2468e7469a7d8d3a1ef`
- **stateRoot:** `sha256-4a6cf2c5a58231f29a3166571752e66dfdee41dafdb52974a7e3fe90ce3020a5`

## Sources

| File | Topic |
| --- | --- |
| [`sources/spdx-license-expressions.md`](sources/spdx-license-expressions.md) | Grammar, operators, ids, `NOASSERTION`/`NONE`, deprecated ids |
| [`sources/spdx-document-structure.md`](sources/spdx-document-structure.md) | Document identity, packages, files, relationships, license fields |
| [`sources/spdx-consumption-safety.md`](sources/spdx-consumption-safety.md) | Declared vs concluded, expression parsing, completeness, trust |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/spdx-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/spdx-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "license" LIMIT 5`, evaluates `verification/policy.json`,
synthesizes the audit receipt the MCP server would write, then runs the portable
receipt workflow:

- `knolo receipt export <id> --audit-dir ... --policy ... --redact`
- `knolo receipt verify verification/search.receipt.json --pack verification/knowledge.v5`
- `knolo receipt cite verification/search.receipt.json --pack verification/knowledge.v5`

It also tampers with the replayed query plan and checks that verification fails.
`verification/` holds the exported bundle and the recorded reports.

## Recorded run

```json
{
  "ok": true,
  "byteSha256": "ba8c2275336ec9819bdb7468f37a3d606cf088c49fa1a2468e7469a7d8d3a1ef",
  "stateRoot": "sha256-4a6cf2c5a58231f29a3166571752e66dfdee41dafdb52974a7e3fe90ce3020a5",
  "bundleSha256": "sha256-5024e6a40f6eab33efc55eb3097b21ca63f4da0930926b3580083bb983d4bdf4",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
