# Certificate Transparency Knowledge Pack

A reusable, open Knowledge Pack about Certificate Transparency (RFC 6962): the log's
Merkle tree structure, inclusion and consistency proof verification, and the SCT trust
model with its pitfalls. Written as original summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `1787cc0c1c93346ff5c83a7e304caa597ce06aca91b644ad4543c1910696a646`
- **stateRoot:** `sha256-eec9b0ad90c01c1964deb46ba6c07515af9f936630008424e1e26591570125e2`

## Sources

| File | Topic |
| --- | --- |
| [`sources/ct-log-structure.md`](sources/ct-log-structure.md) | Leaf/node hashing, domain separation, tree heads |
| [`sources/ct-proofs.md`](sources/ct-proofs.md) | Inclusion and consistency audit algorithms |
| [`sources/ct-verification-safety.md`](sources/ct-verification-safety.md) | SCTs, split views, verifier pitfalls |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/ct-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/ct-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "inclusion" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "1787cc0c1c93346ff5c83a7e304caa597ce06aca91b644ad4543c1910696a646",
  "stateRoot": "sha256-eec9b0ad90c01c1964deb46ba6c07515af9f936630008424e1e26591570125e2",
  "bundleSha256": "sha256-cc7f657d2e7cc4ec49dff8599074831efad066ad71e337a2d8c52adeef4375ae",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
