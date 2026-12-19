# OpenID Connect Knowledge Pack

A reusable, open Knowledge Pack about OpenID Connect Core 1.0: flows and tokens, ID
token validation, and the security pitfalls around redirects, PKCE, mix-up, and token
leakage. Written as original summaries, not copied specification text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `86b55507c7c4c6b25be59ab5e84738b81edd6f40b9bf6d2aa2560ae8a881e3da`
- **stateRoot:** `sha256-2e10be0a4b90a6996d049f066799c5d5c6fcb70548b68305e23a189d6edf1f2c`

## Sources

| File | Topic |
| --- | --- |
| [`sources/oidc-flows-and-tokens.md`](sources/oidc-flows-and-tokens.md) | Roles, ID token claims, code flow, discovery |
| [`sources/oidc-id-token-validation.md`](sources/oidc-id-token-validation.md) | Validation checklist, JWKS, what the token does not say |
| [`sources/oidc-security-pitfalls.md`](sources/oidc-security-pitfalls.md) | Redirects, PKCE, mix-up, leakage, sessions |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/oidc-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/oidc-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "token" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "86b55507c7c4c6b25be59ab5e84738b81edd6f40b9bf6d2aa2560ae8a881e3da",
  "stateRoot": "sha256-2e10be0a4b90a6996d049f066799c5d5c6fcb70548b68305e23a189d6edf1f2c",
  "bundleSha256": "sha256-6b0c9280b654be54372ee91ae62d39acb99fa928ec630363d29b4b685696542b",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
