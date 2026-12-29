# JWT Knowledge Pack

A reusable, open Knowledge Pack about JSON Web Tokens and the JOSE best practices
(RFC 7519, 8725, 7515): structure and claims, correct verification, and the best
practices that prevent the classic vulnerabilities. Written as original summaries,
not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `e4c565e13c79585a1e5290b186f49d1799eb67eb470ea7554cfd6c3b70ebf856`
- **stateRoot:** `sha256-a3596dd33a7acbedd8b8bdb2a8405d20b0f6334813e18814f5f767b93b1e1dbc`

## Sources

| File | Topic |
| --- | --- |
| [`sources/jwt-structure-and-claims.md`](sources/jwt-structure-and-claims.md) | Compact serialization, registered claims, JWK/JWKS, JWE |
| [`sources/jwt-validation.md`](sources/jwt-validation.md) | Verification order, algorithm confusion, exact bytes, clock skew |
| [`sources/jwt-best-practices.md`](sources/jwt-best-practices.md) | RFC 8725 recommendations and real-world failures |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/jwt-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/jwt-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "signature" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "e4c565e13c79585a1e5290b186f49d1799eb67eb470ea7554cfd6c3b70ebf856",
  "stateRoot": "sha256-a3596dd33a7acbedd8b8bdb2a8405d20b0f6334813e18814f5f767b93b1e1dbc",
  "bundleSha256": "sha256-8e45a511e57cc7f8988225f28de9d8dc4f7e4a8e9bdec591ca23eaf8749dfcff",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
