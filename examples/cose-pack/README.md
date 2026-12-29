# COSE Knowledge Pack

A reusable, open Knowledge Pack about COSE (CBOR Object Signing and Encryption,
RFC 9052 and RFC 9053): message structures, header parameters, algorithms, and
verification safety. Written as original summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `dcf3546f05e827398754c68e5e42af166714afb2be10000abeb79780fabd7ca7`
- **stateRoot:** `sha256-a328671aa0fb140c53c2b9cc6a196924ccd25b864aae84a14d759124c99c6c5a`

## Sources

| File | Topic |
| --- | --- |
| [`sources/cose-structures.md`](sources/cose-structures.md) | Sign1/Encrypt0/Mac0, protected vs unprotected, Sig_structure |
| [`sources/cose-headers.md`](sources/cose-headers.md) | Registered labels, `alg`, `crit`, duplicates, `kid` |
| [`sources/cose-algorithms-and-security.md`](sources/cose-algorithms-and-security.md) | Algorithm ids, key maps, verification checklist |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/cose-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/cose-pack/verify.mjs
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

## Recorded output

`knolo receipt verify` (`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_8949c0de0000000000000001",
  "byteSha256": "dcf3546f05e827398754c68e5e42af166714afb2be10000abeb79780fabd7ca7",
  "stateRoot": "sha256-a328671aa0fb140c53c2b9cc6a196924ccd25b864aae84a14d759124c99c6c5a",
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
  "bundleSha256": "sha256-8619d8177d7c436bf71581c2a09ea11cc2c734929adce3126d1d147ad3984879",
  "pack": {
    "byteSha256": "dcf3546f05e827398754c68e5e42af166714afb2be10000abeb79780fabd7ca7",
    "stateRoot": "sha256-a328671aa0fb140c53c2b9cc6a196924ccd25b864aae84a14d759124c99c6c5a"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
