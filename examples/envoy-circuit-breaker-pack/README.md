# Envoy Proxy Circuit Breakers, Outlier Detection & Retries Pack

An original Apache-2.0 Knowledge Image for SRE and service-mesh engineers tuning Envoy Proxy resilience: cluster circuit-breaker thresholds and retry budgets, passive outlier detection and panic threshold interactions, idempotent retry policies with per-try timeouts, and overload manager protection.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `1d034015e14f1a92490e57bf7d81e451fa082ff164bd352307df803ec07ffa5e` |
| State root | `sha256-8c8474b518cc214ca05127fda947b55fdb79164ddae99d7fef08f785953dfaff` |
| Bytes | 16211 |
| Chunks | 12 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `cluster-circuit-breakers-and-budgets` | max_connections, max_pending_requests, max_requests, and retry_budget |
| `outlier-detection-and-panic-threshold` | Passive outlier detection, ejection caps, and panic routing thresholds |
| `retry-policies-and-timeouts` | Idempotent retry_on policies, per_try_timeout, and backoff jitter |
| `overload-manager-and-load-shedding` | Envoy Overload Manager, heap monitors, and graceful connection draining |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/envoy-circuit-breaker-pack/build.mjs
node examples/envoy-circuit-breaker-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/envoy-circuit-breaker-pack/verification/search.receipt.json \
  --pack examples/envoy-circuit-breaker-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_ecbbb04d2a8d4549b4c84c60",
  "byteSha256": "1d034015e14f1a92490e57bf7d81e451fa082ff164bd352307df803ec07ffa5e",
  "stateRoot": "sha256-8c8474b518cc214ca05127fda947b55fdb79164ddae99d7fef08f785953dfaff",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/envoy-circuit-breaker-pack/verification/search.receipt.json \
  --pack examples/envoy-circuit-breaker-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-5608dd3d0e5c480613366a5cbbba3bcc6b51b19c6886423a0acca3a2f4b831b6",
  "pack": {
    "byteSha256": "1d034015e14f1a92490e57bf7d81e451fa082ff164bd352307df803ec07ffa5e",
    "stateRoot": "sha256-8c8474b518cc214ca05127fda947b55fdb79164ddae99d7fef08f785953dfaff"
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
