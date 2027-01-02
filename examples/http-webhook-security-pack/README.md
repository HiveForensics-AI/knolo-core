# HTTP Webhook & API Security Pack

An Apache-2.0 Knowledge Image for agents building, reviewing, or hardening incoming and outgoing HTTP webhook integrations. It covers raw-body HMAC signature verification, replay protection and idempotent event handling, outbound SSRF and DNS-rebinding defenses, bounded retry/backoff and dead-letter queues, and streaming payload size/Content-Type enforcement.

No model calls and no private data were used. All content is original and licensed under Apache-2.0.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `979c293cba4842d93bcf1b2b3d9082bc6531422a005c536a353a63308dd95262`        |
| State   | `sha256-ad03f2321fff062cb4ad2c48655c56c377ba2980bb4d7446071f9cacaf0cb038` |
| Bytes   | 26,931                                                                    |
| Chunks  | 20                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`; `verification/pins.json` records the same pin.

## Contents

| Skill                             | Focus                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `hmac-signature-verification`     | Raw-body HMAC-SHA256 verification, `timingSafeEqual`, dual-secret rotation    |
| `replay-and-idempotency`          | Signed timestamp windows, atomic `event_id` deduplication, out-of-order state |
| `outbound-ssrf-and-dns-rebinding` | Blocking private/metadata IPs, pinned-IP DNS lookups, safe redirect handling  |
| `retry-backoff-and-dead-letter`   | Per-attempt timeouts, jittered backoff, `Retry-After` clamping, DLQ triage    |
| `payload-limits-and-content-type` | Streaming byte caps, strict `Content-Type`, prototype-pollution hardening     |

## Rebuild and Verify

```bash
# Build workspace packages once
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp

# Rebuild the Knowledge Image from skills/ and export with pre-publish safety checks
node examples/http-webhook-security-pack/build.mjs

# Mount over local @knolo/mcp, query, export/verify/cite receipt, and tamper-check
node examples/http-webhook-security-pack/verify.mjs
```

## Receipt Verification Output

A receipt is an integrity check confirming which pinned image and chunks answered a query; it does not prove external truth.

### `knolo receipt verify`

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_90c2c7c7351e4b7a8f5e4fb0",
  "byteSha256": "979c293cba4842d93bcf1b2b3d9082bc6531422a005c536a353a63308dd95262",
  "stateRoot": "sha256-ad03f2321fff062cb4ad2c48655c56c377ba2980bb4d7446071f9cacaf0cb038",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

### `knolo receipt cite`

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-991c901fff01b8cc8a2fecbab639524b017f03b7fc166b4dd7480ee78aac5946",
  "pack": {
    "byteSha256": "979c293cba4842d93bcf1b2b3d9082bc6531422a005c536a353a63308dd95262",
    "stateRoot": "sha256-ad03f2321fff062cb4ad2c48655c56c377ba2980bb4d7446071f9cacaf0cb038"
  }
}
```

### Tamper check

Mutating `pack.byteSha256` in the exported receipt bundle causes `knolo receipt verify` to exit non-zero:

```json
{
  "ok": false,
  "exitCode": 1,
  "error": "knolo: Receipt bundle pack byte digest mismatch."
}
```
