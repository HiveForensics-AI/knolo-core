# PostgreSQL Diagnostics Pack

An original Apache-2.0 Knowledge Image for AI coding and operations agents
diagnosing a slow or stuck PostgreSQL database. It covers the five failure
classes agents most often misdiagnose: query plans read as timings instead of
estimates, lock queues blamed on the waiting queries instead of the blocking
session, index sprawl that taxes every write, autovacuum losing ground on the
largest tables until bloat and wraparound risk grow, and connection counts
that turn a fleet's arithmetic into a memory and context-switching problem.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `eae0d113b69714681a023420176764529156a9c6c9a0f9e92c5a60d3248ba1dc`        |
| State   | `sha256-b6bfd66960efc5d112e69cd5f44c3bfd28fc20ae76c1bd8dc0f8839169d7efbd` |
| Bytes   | 20,930                                                                    |
| Chunks  | 15                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                          | What it covers                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `reading-explain-plans`        | `EXPLAIN (ANALYZE, BUFFERS)` estimate-vs-actual rows, buffer reads, `work_mem` signals  |
| `lock-contention-diagnostics`  | Blocking-session chains, idle-in-transaction holders, who to terminate and who to leave |
| `index-selection-and-bloat`    | `pg_stat_user_indexes` usage checks, composite indexes, the write tax of unused indexes |
| `vacuum-and-autovacuum`        | Dead tuples, per-table autovacuum thresholds, bloat and transaction ID wraparound       |
| `connection-pooling-and-limits` | Connection arithmetic, pool sizing against core count, per-connection memory           |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/postgres-diagnostics-pack/build.mjs
node examples/postgres-diagnostics-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, executes
`FROM chunk SEARCH "autovacuum" LIMIT 5`, exports a redacted
`knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` and `knolo receipt cite`, and asserts that a tampered
bundle is rejected.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/postgres-diagnostics-pack/verification/search.receipt.json \
  --pack examples/postgres-diagnostics-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_d15ec202612150000000abcd",
  "byteSha256": "eae0d113b69714681a023420176764529156a9c6c9a0f9e92c5a60d3248ba1dc",
  "stateRoot": "sha256-b6bfd66960efc5d112e69cd5f44c3bfd28fc20ae76c1bd8dc0f8839169d7efbd",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/postgres-diagnostics-pack/verification/search.receipt.json \
  --pack examples/postgres-diagnostics-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-d1ada4bc10b54770a5a4bd8039d1c202a6e0d4a969181e5b36fcbd9d4ae500c1",
  "pack": {
    "byteSha256": "eae0d113b69714681a023420176764529156a9c6c9a0f9e92c5a60d3248ba1dc",
    "stateRoot": "sha256-b6bfd66960efc5d112e69cd5f44c3bfd28fc20ae76c1bd8dc0f8839169d7efbd"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
