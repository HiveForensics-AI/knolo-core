# ClickHouse MergeTree Primary Keys, Parts & TTL Tuning Pack

An original Apache-2.0 Knowledge Image for data engineers operating ClickHouse MergeTree tables: sparse primary index (`ORDER BY`) column ordering, avoiding `Too many parts` via batch inserts and low-cardinality partitioning, `ReplacingMergeTree` deduplication caveats (`FINAL`), and TTL/skip-index hygiene.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `1c9ee16f55e614065eee12e63536a82da67cfec90bf6339af9a4bbd8ded9b24b` |
| State root | `sha256-f2b41d291e282ddc1400d5b88d6b519acbe334484313be32d6f607361f916935` |
| Bytes | 12142 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `mergetree-order-by-and-sparse-index` | Designing MergeTree ORDER BY sparse primary keys and granularity |
| `batch-inserts-and-too-many-parts` | Preventing Too many parts, safe PARTITION BY granularity, and async_insert |
| `replacingmergetree-and-final-caveats` | ReplacingMergeTree eventual deduplication, FINAL costs, and version columns |
| `ttl-skip-indexes-and-projections` | Data-skipping indexes (minmax/bloom_filter), Projections, and TTL merge overhead |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/clickhouse-mergetree-tuning-pack/build.mjs
node examples/clickhouse-mergetree-tuning-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/clickhouse-mergetree-tuning-pack/verification/search.receipt.json \
  --pack examples/clickhouse-mergetree-tuning-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_6f5244a92e254da4aefce874",
  "byteSha256": "1c9ee16f55e614065eee12e63536a82da67cfec90bf6339af9a4bbd8ded9b24b",
  "stateRoot": "sha256-f2b41d291e282ddc1400d5b88d6b519acbe334484313be32d6f607361f916935",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/clickhouse-mergetree-tuning-pack/verification/search.receipt.json \
  --pack examples/clickhouse-mergetree-tuning-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-6a836fea5cf719cbefd03195f24a8eb81703eddfc21014ce7908758c83ec988c",
  "pack": {
    "byteSha256": "1c9ee16f55e614065eee12e63536a82da67cfec90bf6339af9a4bbd8ded9b24b",
    "stateRoot": "sha256-f2b41d291e282ddc1400d5b88d6b519acbe334484313be32d6f607361f916935"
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
