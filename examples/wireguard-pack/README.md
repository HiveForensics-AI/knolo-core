# WireGuard Knowledge Pack

A reusable, open Knowledge Pack about WireGuard: the Noise handshake and transport,
keys/routing/configuration, and the security model. Written as original summaries,
not copied specification text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `0272318787d1821c675a67b2cb919fb5845b664771205d5aa70e4bdd8b316afb`
- **stateRoot:** `sha256-4006956c30fef7a6c5867c3892bdd84af4780b61b9abf4f2d54e32bf662b0dbe`

## Sources

| File | Topic |
| --- | --- |
| [`sources/wireguard-protocol.md`](sources/wireguard-protocol.md) | Noise_IKpsk2 handshake, messages, timers, cookie, index routing |
| [`sources/wireguard-keys-and-routing.md`](sources/wireguard-keys-and-routing.md) | Keys and PSK, AllowedIPs' dual meaning, MTU, roaming |
| [`sources/wireguard-security.md`](sources/wireguard-security.md) | Properties, limits, key management, common mistakes, hardening |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/wireguard-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/wireguard-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "handshake" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "0272318787d1821c675a67b2cb919fb5845b664771205d5aa70e4bdd8b316afb",
  "stateRoot": "sha256-4006956c30fef7a6c5867c3892bdd84af4780b61b9abf4f2d54e32bf662b0dbe",
  "bundleSha256": "sha256-b415c19d655d8931716fa907f74d5972b7fef4291ed94b49dab71eea3e3965c7",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
