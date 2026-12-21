# OAuth 2.1 Knowledge Pack

A reusable, open Knowledge Pack about OAuth 2.1 and PKCE: flows, tokens and scopes,
and the security pitfalls. Written as original summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `382881270534934387a9c70678876a8132e0285c3bdc4a3140b061391a450b56`
- **stateRoot:** `sha256-a12e772dd21285daaaf034ae2eab6ee4cc3d8d34ec620407f8b698244c372e21`

## Sources

| File | Topic |
| --- | --- |
| [`sources/oauth-flows-and-pkce.md`](sources/oauth-flows-and-pkce.md) | Roles, code + PKCE, other grants, removed flows |
| [`sources/oauth-tokens-and-scopes.md`](sources/oauth-tokens-and-scopes.md) | Access/refresh tokens, scopes, sender constraints, introspection |
| [`sources/oauth-security.md`](sources/oauth-security.md) | Redirect URI, code reuse, state, mix-up, leakage, consent phishing |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/oauth-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/oauth-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "client" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "382881270534934387a9c70678876a8132e0285c3bdc4a3140b061391a450b56",
  "stateRoot": "sha256-a12e772dd21285daaaf034ae2eab6ee4cc3d8d34ec620407f8b698244c372e21",
  "bundleSha256": "sha256-aa9be1a071f3f72aad04716d98fd8c6744debe6ca62b2306b1e25bb670e470f1",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
