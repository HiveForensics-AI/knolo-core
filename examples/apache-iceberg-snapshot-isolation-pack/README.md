# Apache Iceberg Manifest Lists, Snapshot Isolation & Compaction Pack

An original Apache-2.0 Knowledge Image for data lakehouse engineers operating Apache Iceberg tables: immutable metadata tree (`metadata.json` -> manifest list -> manifests -> data/delete files), atomic catalog CAS commits and optimistic concurrency conflicts, Copy-on-Write vs Merge-on-Read delete files, and compaction + orphan-file cleanup safety.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `6abf3d8f5e5e5aa0db297d165df66be0afcd3ee0bd237ed44a0baec3d9c8c931` |
| State root | `sha256-4f4acb09f74f3594a652772aa02454b07d0149454d5f871fc7f483b1adb37085` |
| Bytes | 13226 |
| Chunks | 9 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `metadata-tree-and-atomic-commits` | metadata.json pointer swaps, manifest lists, and atomic catalog CAS commits |
| `copy-on-write-vs-merge-on-read` | CoW vs MoR trade-offs, positional vs equality delete files, and read amplification |
| `compaction-and-small-file-hygiene` | rewrite_data_files, Z-order/sort clustering, and manifest compaction |
| `snapshot-expiration-and-orphan-cleanup` | Safe expire_snapshots retention, time-travel branches/tags, and remove_orphan_files hazards |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/apache-iceberg-snapshot-isolation-pack/build.mjs
node examples/apache-iceberg-snapshot-isolation-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/apache-iceberg-snapshot-isolation-pack/verification/search.receipt.json \
  --pack examples/apache-iceberg-snapshot-isolation-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_fa0886bd4c7a4505935fe77f",
  "byteSha256": "6abf3d8f5e5e5aa0db297d165df66be0afcd3ee0bd237ed44a0baec3d9c8c931",
  "stateRoot": "sha256-4f4acb09f74f3594a652772aa02454b07d0149454d5f871fc7f483b1adb37085",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/apache-iceberg-snapshot-isolation-pack/verification/search.receipt.json \
  --pack examples/apache-iceberg-snapshot-isolation-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-50859cf0521a570a88eb8d1d8770c66611f351ce31f8be70c701c2c113055504",
  "pack": {
    "byteSha256": "6abf3d8f5e5e5aa0db297d165df66be0afcd3ee0bd237ed44a0baec3d9c8c931",
    "stateRoot": "sha256-4f4acb09f74f3594a652772aa02454b07d0149454d5f871fc7f483b1adb37085"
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
