# OpenTelemetry W3C TraceContext & Baggage Propagation Pack

An original Apache-2.0 Knowledge Image for observability and platform engineers diagnosing distributed traces: W3C `traceparent`/`tracestate` wire validation, async/queue/fan-out span linking vs parenting, Baggage size and secret-leakage boundaries, and head vs tail sampling alignment.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `7e8df0c5a95e3e88889659bb03e43027ef6a5057a3882190d3e5581a3e47cc7b` |
| State root | `sha256-9083c631422a439a781591d0ebb94e3a66cff8f5c3db116b7bd9e50d95a004ec` |
| Bytes | 14674 |
| Chunks | 11 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `w3c-traceparent-and-tracestate` | W3C traceparent/tracestate syntax, version rules, and ingress trust boundaries |
| `async-queues-and-span-links` | Messaging context propagation, batch consumers, and SpanLinks vs child spans |
| `baggage-limits-and-security` | W3C Baggage cardinality, PII/secret hygiene, and propagation boundaries |
| `head-and-tail-sampling-alignment` | ParentBased head sampling, Collector tail sampling, and span metrics |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/opentelemetry-context-propagation-pack/build.mjs
node examples/opentelemetry-context-propagation-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/opentelemetry-context-propagation-pack/verification/search.receipt.json \
  --pack examples/opentelemetry-context-propagation-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_3a83f6044c99440aafed91ef",
  "byteSha256": "7e8df0c5a95e3e88889659bb03e43027ef6a5057a3882190d3e5581a3e47cc7b",
  "stateRoot": "sha256-9083c631422a439a781591d0ebb94e3a66cff8f5c3db116b7bd9e50d95a004ec",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/opentelemetry-context-propagation-pack/verification/search.receipt.json \
  --pack examples/opentelemetry-context-propagation-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-48d06690a98563b309de2291d58d88ba99577c480fb46b81b93b28961b078e15",
  "pack": {
    "byteSha256": "7e8df0c5a95e3e88889659bb03e43027ef6a5057a3882190d3e5581a3e47cc7b",
    "stateRoot": "sha256-9083c631422a439a781591d0ebb94e3a66cff8f5c3db116b7bd9e50d95a004ec"
  }
}
```

Tampering with `pack.byteSha256` in a copy of the receipt bundle is rejected (`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. See [`LICENSE`](LICENSE). The pack contains original technical reference notes with zero private data or credentials (`verification/export-report.json` reports zero findings).
