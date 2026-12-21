# SSH Knowledge Pack

A reusable, open Knowledge Pack about SSH: the transport and key exchange, user
authentication and the connection protocol, and the security model including the
Terrapin attack. Written as original summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `d9d27c5f2972d32e1ee78ec737d08ae41c0742f770e1f6d8d253ba1f954d7bad`
- **stateRoot:** `sha256-eff1846cc8bc398b871af6d72dbbfcb052d82cc983d260b19d60e2dbb7a147bd`

## Sources

| File | Topic |
| --- | --- |
| [`sources/ssh-transport-and-kex.md`](sources/ssh-transport-and-kex.md) | Packets, KEXINIT, exchange hash, key derivation, rekeying |
| [`sources/ssh-authentication-and-connection.md`](sources/ssh-authentication-and-connection.md) | userauth methods, channels, requests, flow control |
| [`sources/ssh-security.md`](sources/ssh-security.md) | Host keys, key hygiene, Terrapin, weak algorithms |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/ssh-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/ssh-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "key" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "d9d27c5f2972d32e1ee78ec737d08ae41c0742f770e1f6d8d253ba1f954d7bad",
  "stateRoot": "sha256-eff1846cc8bc398b871af6d72dbbfcb052d82cc983d260b19d60e2dbb7a147bd",
  "bundleSha256": "sha256-b2986773ef6e50e22547ef7d4fc2adbb36eeae3424690fe903fd64cc69e61172",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
