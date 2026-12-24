# OpenAPI 3.1 Contract Safety Pack

An original Apache-2.0 Knowledge Pack for reviewing HTTP API and OpenAPI 3.1 changes before release. It covers breaking schema diffs, parameter and status code compatibility, `Idempotency-Key` and cursor pagination rules, RFC 9457 Problem Details error envelopes, and safe deprecation and sunset rollouts.

All notes are written from scratch under Apache-2.0. No secrets, private data, hosted vector database, or remote query server are used.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `46b0bc7652b5c1423618c7af3927f9e9ba747677da26a4be8332eae3cd5325fe`        |
| State   | `sha256-f3334040b3b4918a8ef452cf720df267a00ab5f04d72f95773a40c8a01d4a750` |
| Bytes   | 27,422                                                                    |
| Chunks  | 18                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, with its pin recorded in `verification/pins.json`, policy in `verification/policy.json`, and export summary in `verification/export-report.json`.

## Contents

| Skill                              | What it covers                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------- |
| `breaking-schema-changes`          | Request/response schema compatibility rules and OpenAPI 3.1 JSON Schema changes     |
| `endpoint-and-param-compatibility` | Path, method, parameter serialization, status code, header, and media type checks   |
| `idempotency-and-pagination`       | `Idempotency-Key` replay/conflict behavior and stable opaque cursor pagination      |
| `error-envelopes-and-auth`         | RFC 9457 `application/problem+json` envelopes, stable error codes, and auth changes |
| `deprecation-and-sunset`           | `deprecated: true`, `Deprecation`/`Sunset` headers, and expand-and-contract steps   |

## Rebuild and verify locally

From the repository root, after installing dependencies:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/openapi-contract-safety-pack/build.mjs
node examples/openapi-contract-safety-pack/verify.mjs
```

`verify.mjs` checks that `verification/skills.v5`, `verification/pins.json`, and this README match, starts the local `@knolo/mcp` server over stdio, runs `knolo_search` for `Idempotency-Key`, exports a redacted receipt bundle, runs `knolo receipt verify` and `knolo receipt cite`, and checks that a modified digest fails verification. Per-run temporary files stay in the OS temp directory so the checkout remains clean.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/openapi-contract-safety-pack/verification/search.receipt.json \
  --pack examples/openapi-contract-safety-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_0dcef6aaca324d3996b5afe3",
  "byteSha256": "46b0bc7652b5c1423618c7af3927f9e9ba747677da26a4be8332eae3cd5325fe",
  "stateRoot": "sha256-f3334040b3b4918a8ef452cf720df267a00ab5f04d72f95773a40c8a01d4a750",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/openapi-contract-safety-pack/verification/search.receipt.json \
  --pack examples/openapi-contract-safety-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-6a1df11a848cec5ae69a71124e15c17a3c48198ce7a836d44cead3afd8b96c6f",
  "pack": {
    "byteSha256": "46b0bc7652b5c1423618c7af3927f9e9ba747677da26a4be8332eae3cd5325fe",
    "stateRoot": "sha256-f3334040b3b4918a8ef452cf720df267a00ab5f04d72f95773a40c8a01d4a750"
  }
}
```

A receipt is an integrity check against the pinned image. It does not mean a claim is proven.
