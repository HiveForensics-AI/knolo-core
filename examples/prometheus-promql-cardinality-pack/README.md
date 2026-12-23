# Prometheus Label Cardinality, TSDB Compaction & PromQL Pitfalls Pack

An original Apache-2.0 Knowledge Image for SRE and observability engineers operating Prometheus: label cardinality caps and relabeling hygiene, `rate()`/`irate()`/`increase()` and histogram quantile traps, recording rules and subqueries, and TSDB WAL/head-block OOM triage.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `8073bdefb69de22d82b9cc00d65e4bbd968396b1c0de346755c283c49f7ff735` |
| State root | `sha256-2b37f3220c610d79b3963fdf1d887afe85cf14341dfc3395567d477ac9cca95a` |
| Bytes | 15133 |
| Chunks | 11 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `label-cardinality-and-relabeling` | Preventing label cardinality explosions with route normalization and metric_relabel_configs |
| `promql-rate-and-histogram-traps` | rate vs irate, counter resets, histogram_quantile aggregation order, and staleness |
| `recording-rules-and-alert-stability` | Recording rules, for durations, absent() edge cases, and vector matching |
| `tsdb-wal-and-memory-triage` | TSDB head block memory sizing, WAL replay time, and OOM recovery |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/prometheus-promql-cardinality-pack/build.mjs
node examples/prometheus-promql-cardinality-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/prometheus-promql-cardinality-pack/verification/search.receipt.json \
  --pack examples/prometheus-promql-cardinality-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_88a13a1c215a4d2c89e735cc",
  "byteSha256": "8073bdefb69de22d82b9cc00d65e4bbd968396b1c0de346755c283c49f7ff735",
  "stateRoot": "sha256-2b37f3220c610d79b3963fdf1d887afe85cf14341dfc3395567d477ac9cca95a",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/prometheus-promql-cardinality-pack/verification/search.receipt.json \
  --pack examples/prometheus-promql-cardinality-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-6f86c22b23ccc77f09db0941aab4edf32da72b2e55cb052b10fbe6e1be98d567",
  "pack": {
    "byteSha256": "8073bdefb69de22d82b9cc00d65e4bbd968396b1c0de346755c283c49f7ff735",
    "stateRoot": "sha256-2b37f3220c610d79b3963fdf1d887afe85cf14341dfc3395567d477ac9cca95a"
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
