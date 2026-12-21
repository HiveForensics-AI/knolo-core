# DPoP Knowledge Pack

A reusable, open Knowledge Pack about DPoP (RFC 9449): proof JWTs, token binding at the
authorization and resource servers, and deployment notes. Written as original
summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `7cec47b4295e393cce9c9dd715d03f5e7f1b3e365230fcccc0cd7c5cf01cd305`
- **stateRoot:** `sha256-f623d8e48842490881fb130065c15d6a7a863febbbbac57ace3693867fd07fa1`

## Sources

| File | Topic |
| --- | --- |
| [`sources/dpop-proofs.md`](sources/dpop-proofs.md) | Proof JWT headers/claims, token request, resource request, nonces, thumbprint |
| [`sources/dpop-verification.md`](sources/dpop-verification.md) | Resource-server checks, AS checks, refresh tokens, common bugs |
| [`sources/dpop-deployment.md`](sources/dpop-deployment.md) | PKCE, key storage, replay, htu normalization, compatibility, limits |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/dpop-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/dpop-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "proof" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "7cec47b4295e393cce9c9dd715d03f5e7f1b3e365230fcccc0cd7c5cf01cd305",
  "stateRoot": "sha256-f623d8e48842490881fb130065c15d6a7a863febbbbac57ace3693867fd07fa1",
  "bundleSha256": "sha256-b8a5bb6cb054382a8a1168fa01dca46e30c3c6a41e8694a22a13667a70609c75",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
