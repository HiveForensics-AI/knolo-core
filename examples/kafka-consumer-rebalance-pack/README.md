# Apache Kafka Consumer Group Rebalance & Offset Recovery Pack

An original Apache-2.0 Knowledge Image for backend and streaming engineers operating Apache Kafka consumer groups: eager vs CooperativeSticky and KIP-848 rebalances, max.poll.interval.ms and session timeout tuning, manual offset commit and poison-pill/DLQ handling, and consumer lag recovery.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `0b3379506c60a4c9321caf724d27035ada0ef93aa053a1668fd980fac45b73b4` |
| State root | `sha256-b3f52dacf36840bac09f8b711bbf9f65fb20cd89c909697f9a7f388929e2158a` |
| Bytes | 16028 |
| Chunks | 12 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `rebalance-protocols-and-membership` | CooperativeStickyAssignor, static membership, and KIP-848 protocol |
| `poll-interval-and-heartbeat-tuning` | Preventing rebalance storms from max.poll.interval.ms and heartbeat timeouts |
| `offset-commits-and-poison-pills` | Manual offset commits, CommitFailedException, and poison-pill DLQ isolation |
| `lag-triage-and-offset-recovery` | Consumer lag diagnostics, partition skew, and safe offset resets |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/kafka-consumer-rebalance-pack/build.mjs
node examples/kafka-consumer-rebalance-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/kafka-consumer-rebalance-pack/verification/search.receipt.json \
  --pack examples/kafka-consumer-rebalance-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_99844b6422f841d590e22040",
  "byteSha256": "0b3379506c60a4c9321caf724d27035ada0ef93aa053a1668fd980fac45b73b4",
  "stateRoot": "sha256-b3f52dacf36840bac09f8b711bbf9f65fb20cd89c909697f9a7f388929e2158a",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/kafka-consumer-rebalance-pack/verification/search.receipt.json \
  --pack examples/kafka-consumer-rebalance-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-bebcc120660279b94322e3e1fb50b28b62197aafb10b5766c5500ffa97709f69",
  "pack": {
    "byteSha256": "0b3379506c60a4c9321caf724d27035ada0ef93aa053a1668fd980fac45b73b4",
    "stateRoot": "sha256-b3f52dacf36840bac09f8b711bbf9f65fb20cd89c909697f9a7f388929e2158a"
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
