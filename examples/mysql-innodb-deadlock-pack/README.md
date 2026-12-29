# MySQL InnoDB Gap Locks, Next-Key Locks & Deadlock Triage Pack

An original Apache-2.0 Knowledge Image for database and backend engineers diagnosing MySQL InnoDB concurrency faults: record/gap/next-key and insert-intention locks under REPEATABLE READ vs READ COMMITTED, reading SHOW ENGINE INNODB STATUS deadlock graphs, index-driven lock scope minimization, and idempotent deadlock retry patterns.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `c6dc7c29623859b93df4cf1df6b37abd0047be3d2159190cde63c1ce687e72f5` |
| State root | `sha256-206f7928b0dc945f0c3f48c18d4537fdb4c9deaa43e2f1a6083b2d0cd0a08764` |
| Bytes | 15487 |
| Chunks | 11 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `innodb-lock-types-and-isolation` | Record locks, gap locks, next-key locks, and REPEATABLE READ vs READ COMMITTED |
| `reading-innodb-deadlock-status` | Decoding SHOW ENGINE INNODB STATUS and performance_schema.data_locks |
| `minimizing-lock-scope-and-order` | Preventing deadlocks via covering indexes, lock ordering, and short transactions |
| `deadlock-retries-and-nowait` | Application retry discipline for error 1213, SKIP LOCKED, and NOWAIT |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/mysql-innodb-deadlock-pack/build.mjs
node examples/mysql-innodb-deadlock-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/mysql-innodb-deadlock-pack/verification/search.receipt.json \
  --pack examples/mysql-innodb-deadlock-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_3f3cca943b314c6dab848a88",
  "byteSha256": "c6dc7c29623859b93df4cf1df6b37abd0047be3d2159190cde63c1ce687e72f5",
  "stateRoot": "sha256-206f7928b0dc945f0c3f48c18d4537fdb4c9deaa43e2f1a6083b2d0cd0a08764",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/mysql-innodb-deadlock-pack/verification/search.receipt.json \
  --pack examples/mysql-innodb-deadlock-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-84d91c950d0cd0ee8ab9eb6a8be4e7d2b4094ea0d49ad4c1e82eba1f454c6a37",
  "pack": {
    "byteSha256": "c6dc7c29623859b93df4cf1df6b37abd0047be3d2159190cde63c1ce687e72f5",
    "stateRoot": "sha256-206f7928b0dc945f0c3f48c18d4537fdb4c9deaa43e2f1a6083b2d0cd0a08764"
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
