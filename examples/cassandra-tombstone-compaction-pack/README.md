# Apache Cassandra Tombstones, Repair & Compaction Strategy Tuning Pack

An original Apache-2.0 Knowledge Image for distributed database engineers operating Apache Cassandra / ScyllaDB: tombstone accumulation and `TombstoneOverwhelmingException` triage, `gc_grace_seconds` vs anti-entropy repair windows (preventing zombie data resurrection), choosing STCS/LCS/TWCS/UCS compaction strategies, and wide-partition + `LOCAL_QUORUM` consistency rules.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `c2f1cf8bf2c520d73a7702ff7c8b798c3edf87b0ebb09b78cc984f0ffab50358` |
| State root | `sha256-fa641e4725bae84c17e5d062638a6145c44576716cadcff5367eda5890711378` |
| Bytes | 12500 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `tombstones-and-null-write-traps` | How DELETE, TTL, and explicit NULL inserts create tombstones and break reads |
| `gc-grace-seconds-and-zombies` | Anti-entropy repair cadence vs gc_grace_seconds to prevent deleted-data resurrection |
| `compaction-strategies-stcs-lcs-twcs` | Selecting STCS, LCS, TWCS, or Unified Compaction (UCS) and disk headroom rules |
| `partition-sizing-and-quorum-math` | Bounding partition size (< 100 MB), avoiding ALLOW FILTERING, and R+W > RF consistency |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/cassandra-tombstone-compaction-pack/build.mjs
node examples/cassandra-tombstone-compaction-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/cassandra-tombstone-compaction-pack/verification/search.receipt.json \
  --pack examples/cassandra-tombstone-compaction-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_40fda3b7538c4259a9859de1",
  "byteSha256": "c2f1cf8bf2c520d73a7702ff7c8b798c3edf87b0ebb09b78cc984f0ffab50358",
  "stateRoot": "sha256-fa641e4725bae84c17e5d062638a6145c44576716cadcff5367eda5890711378",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/cassandra-tombstone-compaction-pack/verification/search.receipt.json \
  --pack examples/cassandra-tombstone-compaction-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-7b246ecfb794f25424e17e81af10b1ec8708ea574687beb1f7f64d1a1ef8145b",
  "pack": {
    "byteSha256": "c2f1cf8bf2c520d73a7702ff7c8b798c3edf87b0ebb09b78cc984f0ffab50358",
    "stateRoot": "sha256-fa641e4725bae84c17e5d062638a6145c44576716cadcff5367eda5890711378"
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
