# Webhook Delivery Security Pack

An original Apache-2.0 Knowledge Image for AI coding and security agents
building or auditing inbound webhook receivers and outbound webhook dispatchers.
It covers the five highest-impact production failure modes: raw-body HMAC
verification and constant-time comparison with key rotation, timestamp replay
windows and atomic idempotency, outbound SSRF and DNS rebinding defense, fast
async acknowledgment with bounded retry backpressure, and streaming payload
limits with tenant/environment binding.

All skills were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `93f9f66bfae7d4a82abb2d37873a2577ba4046075677dfce0beb00337d98a155`        |
| State   | `sha256-596e5a148ef0704af9519f6981f4c65840cd8ccf90641a9103d153aaf4c04f2d` |
| Bytes   | 32,696                                                                    |
| Chunks  | 25                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                              | What it covers                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| `hmac-raw-body-and-timing`         | Raw-byte HMAC-SHA256 verification, `timingSafeEqual` length checks, secret rotation  |
| `replay-window-and-idempotency`    | Signed timestamps, replay tolerance, atomic unique-key dedupe, out-of-order guards   |
| `outbound-ssrf-and-dns-rebinding`  | Private/CGNAT/metadata/IPv4-mapped IPv6 denies, connect-time IP pinning, redirects   |
| `async-ack-and-retry-backpressure` | Fast 2xx ack before heavy work, jittered backoff, `Retry-After`, bounded body reads  |
| `payload-limits-and-tenant-binding`| Streaming byte caps (`413`), post-HMAC JSON parse, tenant/mode binding, header hygiene |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/webhook-delivery-security-pack/build.mjs
node examples/webhook-delivery-security-pack/verify.mjs
```

- `build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and
  `knolo-box export --license Apache-2.0`, then performs a second clean build
  in an isolated temporary directory and asserts identical `sha256` and
  `stateRoot`.
- `verify.mjs` checks the committed pin and all 5 skill topics, mounts
  `verification/skills.v5` over `@knolo/mcp` stdio (`knolo_search`), exports a
  caller-redacted `knolo-receipt-bundle-v1` with `knolo receipt export`,
  verifies it with `knolo receipt verify`, cites it with `knolo receipt cite`,
  confirms a tampered bundle fails with a query result root mismatch, and
  re-verifies the committed `verification/search.receipt.json`.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/webhook-delivery-security-pack/verification/search.receipt.json \
  --pack examples/webhook-delivery-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_3dcc03a4fc034195a16b71a9",
  "byteSha256": "93f9f66bfae7d4a82abb2d37873a2577ba4046075677dfce0beb00337d98a155",
  "stateRoot": "sha256-596e5a148ef0704af9519f6981f4c65840cd8ccf90641a9103d153aaf4c04f2d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/webhook-delivery-security-pack/verification/search.receipt.json \
  --pack examples/webhook-delivery-security-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-ed8144debe5359def4fa731e2b8d5bac8960014dd54b1bc20996b206a12f4d2e",
  "pack": {
    "byteSha256": "93f9f66bfae7d4a82abb2d37873a2577ba4046075677dfce0beb00337d98a155",
    "stateRoot": "sha256-596e5a148ef0704af9519f6981f4c65840cd8ccf90641a9103d153aaf4c04f2d"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
