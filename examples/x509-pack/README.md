# X.509 Knowledge Pack

A reusable, open Knowledge Pack about X.509 (RFC 5280) and TLS certificate
verification: certificate structure, path validation, and the mistakes that make
verification useless. Written as original summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `254ede3f7974fb14a45664ac89b811c0cf767d1f28e4aa4f77070cbcf67fca16`
- **stateRoot:** `sha256-e81eb7da83927e45137a44842661c5c93bb75bdb377c6a5852578164035b8479`

## Sources

| File | Topic |
| --- | --- |
| [`sources/x509-certificate-structure.md`](sources/x509-certificate-structure.md) | Certificate layout, TBS fields, extensions, DER |
| [`sources/x509-path-validation.md`](sources/x509-path-validation.md) | Validation inputs and the per-certificate algorithm |
| [`sources/x509-verification-mistakes.md`](sources/x509-verification-mistakes.md) | Hostname, expiry, revocation, trust store, pinning, mTLS |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/x509-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/x509-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "certificate" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "254ede3f7974fb14a45664ac89b811c0cf767d1f28e4aa4f77070cbcf67fca16",
  "stateRoot": "sha256-e81eb7da83927e45137a44842661c5c93bb75bdb377c6a5852578164035b8479",
  "bundleSha256": "sha256-057251755f51777a03cf1c5aaf0b37de20013d0c87c3267c1e8adf20ae3c803e",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
