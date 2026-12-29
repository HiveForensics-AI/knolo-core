# gRPC Reliability and Security Pack

An original Apache-2.0 Knowledge Image for AI coding and operations agents
designing, reviewing, or hardening gRPC services and clients. It covers five
production failure and security areas: deadline propagation and cancellation
(`grpc-timeout`, `DEADLINE_EXCEEDED` vs `CANCELLED`), retry policies and
idempotency guards (`UNAVAILABLE`, `retryThrottling`, idempotency keys),
HTTP/2 keepalive tuning and channel lifecycle (`ENHANCE_YOUR_CALM`,
`too_many_pings`, `max_connection_age_ms`, L7 load balancing), flow control
and message bounds (`max_receive_message_length`, stream backpressure,
chunking), and mTLS verification and auth metadata boundaries
(`PerRPCCredentials`, SAN/SPIFFE identity, untrusted header stripping).

All notes were written from scratch under Apache-2.0 with no private data,
no secrets, and no hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `6f27ac750016f7a1383f41d6768de041c7f377c6a53e0b2e5e15d2f61302ae50`        |
| State   | `sha256-e713e0cd3d6bcf852e3ec8bd88d465081ea78b525316acafd754f8281661cb0d` |
| Bytes   | 19,955                                                                    |
| Chunks  | 15                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                     | What it covers                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------- |
| `deadline-propagation`    | Explicit deadlines, `grpc-timeout` hop propagation, cancellation cleanup            |
| `retry-and-idempotency`   | Retryable status codes, idempotency keys, exponential backoff, `retryThrottling`    |
| `keepalive-and-channels`  | Channel reuse, `ENHANCE_YOUR_CALM` keepalive alignment, `max_connection_age_ms`, L7 |
| `flow-control-and-bounds` | Symmetric message size caps, stream backpressure, chunked blob transfer             |
| `mtls-and-auth-metadata`  | mTLS SAN/SPIFFE verification, `PerRPCCredentials`, stripping untrusted headers      |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/grpc-reliability-pack/build.mjs
node examples/grpc-reliability-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5` through `@knolo/mcp` over stdio,
runs `knolo_verify`, `knolo_search` (`ENHANCE_YOUR_CALM keepalive`), and
`knolo_get`, exports a caller-redacted `knolo-receipt-bundle-v1` with
`knolo receipt export --redact`, runs `knolo receipt verify` and
`knolo receipt cite` on both the live and committed receipts, and verifies that
tampering with the query text fails verification.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/grpc-reliability-pack/verification/search.receipt.json \
  --pack examples/grpc-reliability-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_f0e07b59857c4b12a509a889",
  "byteSha256": "6f27ac750016f7a1383f41d6768de041c7f377c6a53e0b2e5e15d2f61302ae50",
  "stateRoot": "sha256-e713e0cd3d6bcf852e3ec8bd88d465081ea78b525316acafd754f8281661cb0d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/grpc-reliability-pack/verification/search.receipt.json \
  --pack examples/grpc-reliability-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-9c0c48010e87dac4f72dda239d4df72b57711b1e58bf0684fc980201a3d3ee01",
  "pack": {
    "byteSha256": "6f27ac750016f7a1383f41d6768de041c7f377c6a53e0b2e5e15d2f61302ae50",
    "stateRoot": "sha256-e713e0cd3d6bcf852e3ec8bd88d465081ea78b525316acafd754f8281661cb0d"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
