# Verifiable Credentials Knowledge Pack

A reusable, open Knowledge Pack about W3C Verifiable Credentials 2.0 and the DID key
binding behind them: roles, structure, proof formats, verification rules, and security
pitfalls. Written as original summaries, not copied specification text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `007e654097667d4ebb5b8eea7256d00eba919114dc085c07b297a278aea40d27`
- **stateRoot:** `sha256-680bdb2b10d664fc111ab2e99af0dc5a60ff39d09ca5379b6eab71580e9161b0`

## Sources

| File | Topic |
| --- | --- |
| [`sources/vc-data-model.md`](sources/vc-data-model.md) | Roles, structure, proof formats, status |
| [`sources/vc-verification.md`](sources/vc-verification.md) | Checklist, subject binding, JSON-LD and replay risks |
| [`sources/did-key-binding.md`](sources/did-key-binding.md) | DID documents, proof purposes, key rotation |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/vc-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/vc-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "credential" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "007e654097667d4ebb5b8eea7256d00eba919114dc085c07b297a278aea40d27",
  "stateRoot": "sha256-680bdb2b10d664fc111ab2e99af0dc5a60ff39d09ca5379b6eab71580e9161b0",
  "bundleSha256": "sha256-fde84cb19da783a9bd82eceb857d718970084bfd8f0c6a85d34b2f626e3e60d8",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
