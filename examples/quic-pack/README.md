# QUIC and HTTP/3 Knowledge Pack

A reusable, open Knowledge Pack about QUIC (RFC 9000) and HTTP/3 (RFC 9114): transport
basics, the HTTP/3 mapping with QPACK, and the security considerations. Written as
original summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `41099d038066ba233f8fc3c7b68c82c50ce7ad40976fa3bbafeeb3f4ad51d2bd`
- **stateRoot:** `sha256-3038872ac53f34429f27d14359638429e503bc083ed6136b9febeab93396d973`

## Sources

| File | Topic |
| --- | --- |
| [`sources/quic-transport.md`](sources/quic-transport.md) | Packets, connection IDs, streams, loss recovery, handshake |
| [`sources/http3-mapping.md`](sources/http3-mapping.md) | Streams, frames, QPACK, 0-RTT, comparison with HTTP/2 |
| [`sources/quic-security.md`](sources/quic-security.md) | Amplification, 0-RTT replay, migration, privacy, DoS |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/quic-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/quic-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "packet" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "41099d038066ba233f8fc3c7b68c82c50ce7ad40976fa3bbafeeb3f4ad51d2bd",
  "stateRoot": "sha256-3038872ac53f34429f27d14359638429e503bc083ed6136b9febeab93396d973",
  "bundleSha256": "sha256-be6868333afe3a7b6a333eff3573ed5c361875f2e4792497b79e171b9656bc55",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
