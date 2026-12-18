# WebSocket Knowledge Pack

A reusable, open Knowledge Pack about WebSocket (RFC 6455): the opening handshake and
frame format, the protocol rules a peer must enforce, and the security model. Written
as original summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `2d19c7505dd1ef6623baead82851ef618cf81d5974977d23c79aa38349c4dbec`
- **stateRoot:** `sha256-6252b648c2210d0b816dbf6513d2baa8e142d61346915008314a8082ea44c7d1`

## Sources

| File | Topic |
| --- | --- |
| [`sources/websocket-handshake-and-framing.md`](sources/websocket-handshake-and-framing.md) | Upgrade handshake, `Sec-WebSocket-Accept`, frame layout, masking, close codes |
| [`sources/websocket-protocol-rules.md`](sources/websocket-protocol-rules.md) | Receiver checks, sending, extensions, limits, subprotocols |
| [`sources/websocket-security.md`](sources/websocket-security.md) | Cross-site hijacking, Origin, DoS, compression, TLS, authz |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/websocket-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/websocket-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "frame" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "2d19c7505dd1ef6623baead82851ef618cf81d5974977d23c79aa38349c4dbec",
  "stateRoot": "sha256-6252b648c2210d0b816dbf6513d2baa8e142d61346915008314a8082ea44c7d1",
  "bundleSha256": "sha256-24a9cc3b6408c0c728737e187e038839f6cd8329b15f3f9aab5fd7eeee479b20",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
