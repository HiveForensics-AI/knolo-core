# HTTP/2 Knowledge Pack

A reusable, open Knowledge Pack about HTTP/2 (RFC 9113): framing and streams,
request/header semantics, and the attack surface with server hardening. Written as
original summaries, not copied RFC text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `565b8e2445169f159e1ecd50e4619ee0794f7c8cd13e7a9bd586f9b89ee15a03`
- **stateRoot:** `sha256-7c5a22b988e854978791fc162624628e26b6bd05f38b2ec1ab3f9acaf07095ec`

## Sources

| File | Topic |
| --- | --- |
| [`sources/http2-frames-and-streams.md`](sources/http2-frames-and-streams.md) | Frame types, connection preface, stream states, flow control, HPACK |
| [`sources/http2-requests-and-headers.md`](sources/http2-requests-and-headers.md) | Pseudo-headers, header rules, body framing, h2c |
| [`sources/http2-attack-surface.md`](sources/http2-attack-surface.md) | Rapid Reset, CONTINUATION flood, HPACK bomb, smuggling, hardening |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/http2-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/http2-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "stream" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "565b8e2445169f159e1ecd50e4619ee0794f7c8cd13e7a9bd586f9b89ee15a03",
  "stateRoot": "sha256-7c5a22b988e854978791fc162624628e26b6bd05f38b2ec1ab3f9acaf07095ec",
  "bundleSha256": "sha256-2d5627ac860450d209e47eafae0b88b3fbae36720f34c829775a1530cc610cd1",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
