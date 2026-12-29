# Elasticsearch / OpenSearch Shard Sizing, Watermarks & Mapping Explosion Pack

An original Apache-2.0 Knowledge Image for search and observability engineers operating Elasticsearch / OpenSearch clusters: 10–50 GiB shard sizing and avoiding oversharding, disk allocation watermarks (`85%`/`90%`/`95%` read-only index blocks), preventing mapping explosions, and JVM heap / circuit-breaker triage.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `9d60ad1ad15eae4c11e744fad0ca99647a43b6a107653ea5a645b26e144c088b` |
| State root | `sha256-3393813ecd024c78fa65b0146d8aaa175d80ed81f136248cb027d677fea7fd7b` |
| Bytes | 13261 |
| Chunks | 9 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `shard-sizing-and-oversharding` | Targeting 10-50 GiB shards, avoiding daily-index oversharding, and ILM rollover |
| `disk-watermarks-and-readonly-blocks` | Low/high/flood-stage disk watermarks (85%/90%/95%) and clearing read_only_allow_delete |
| `mapping-explosion-and-dynamic-fields` | Controlling dynamic mappings, flattened fields, and index.mapping.total_fields.limit |
| `heap-sizing-and-circuit-breakers` | JVM <= 31 GiB compressed OOPs ceiling, OS page cache, and circuit-breaker triage |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/elasticsearch-shard-allocation-pack/build.mjs
node examples/elasticsearch-shard-allocation-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/elasticsearch-shard-allocation-pack/verification/search.receipt.json \
  --pack examples/elasticsearch-shard-allocation-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_125b15bcdee9457e841c4374",
  "byteSha256": "9d60ad1ad15eae4c11e744fad0ca99647a43b6a107653ea5a645b26e144c088b",
  "stateRoot": "sha256-3393813ecd024c78fa65b0146d8aaa175d80ed81f136248cb027d677fea7fd7b",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/elasticsearch-shard-allocation-pack/verification/search.receipt.json \
  --pack examples/elasticsearch-shard-allocation-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-3f500964439c5d24e0637ba3ce8b8ed59c835bb8b6d4478fc0c75eeb1faacfd2",
  "pack": {
    "byteSha256": "9d60ad1ad15eae4c11e744fad0ca99647a43b6a107653ea5a645b26e144c088b",
    "stateRoot": "sha256-3393813ecd024c78fa65b0146d8aaa175d80ed81f136248cb027d677fea7fd7b"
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
