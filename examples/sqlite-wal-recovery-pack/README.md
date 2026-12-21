# SQLite WAL, Locking, and Crash-Recovery Operations Pack

An original Apache-2.0 Knowledge Image for local-first and server-side AI coding
agents operating production SQLite databases in Write-Ahead Logging (WAL) mode.
It covers five recurring operational failure modes: unbounded `-wal` growth from
long-lived read snapshots (`PASSIVE` vs `FULL`/`RESTART`/`TRUNCATE`),
`BEGIN DEFERRED` write-upgrade deadlocks that bypass `PRAGMA busy_timeout`
(`SQLITE_BUSY_SNAPSHOT`), unsafe live file copies and `-wal`/`-shm` sidecar
deletion hazards (`VACUUM INTO`, Online Backup API, `synchronous = NORMAL` vs
`FULL`), connection-scoped `PRAGMA foreign_keys = ON` and safe 12-step table
rebuild migrations, and read-only forensic corruption triage (`quick_check`,
`integrity_check`, `?immutable=1` hazards, and `sqlite3 .recover`).

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `d81dee65194ee38d796ab56f222a682ebe8852beba0dd95d22fe8d7a4b4dfb4a`        |
| State   | `sha256-1316ccf19eabea7960f9a784deee25a079c75f19169a778f00a883a980df3c21` |
| Bytes   | 32,389                                                                    |
| Chunks  | 25                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json`,
`verification/export-report.json`, and `verification/search.receipt.json`.

## Contents

| Skill                                   | What it covers                                                                                  |
| --------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `wal-checkpoint-starvation`             | Read-mark pinning, `PASSIVE`/`FULL`/`RESTART`/`TRUNCATE` modes, `(busy, log, checkpointed)`     |
| `busy-timeout-and-immediate-tx`         | Why `BEGIN DEFERRED` upgrades bypass `busy_timeout` (`SQLITE_BUSY_SNAPSHOT`), `BEGIN IMMEDIATE` |
| `crash-recovery-and-shm-hazards`        | `VACUUM INTO` / Online Backup API, never deleting `-wal`/`-shm`, NFS hazards, `synchronous`     |
| `foreign-keys-and-migration-safety`     | Per-connection `PRAGMA foreign_keys = ON`, safe 12-step table rebuilds, `foreign_key_check`     |
| `corruption-triage-and-integrity-check` | Forensic trio snapshot, `quick_check` vs `integrity_check`, `?immutable=1`, `.recover`          |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/sqlite-wal-recovery-pack/build.mjs
node examples/sqlite-wal-recovery-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, verifies its SHA-256 and
`stateRoot` pins, runs topic coverage probes (`SQLITE_BUSY_SNAPSHOT`, `VACUUM`,
`integrity_check`), exports a redacted `knolo-receipt-bundle-v1` in a temporary
directory, runs `knolo receipt verify` and `knolo receipt cite`, and asserts
that both a tampered receipt bundle and tampered pack bytes are rejected.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/sqlite-wal-recovery-pack/verification/search.receipt.json \
  --pack examples/sqlite-wal-recovery-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_517e0a1b2c3d4e5f60718294",
  "byteSha256": "d81dee65194ee38d796ab56f222a682ebe8852beba0dd95d22fe8d7a4b4dfb4a",
  "stateRoot": "sha256-1316ccf19eabea7960f9a784deee25a079c75f19169a778f00a883a980df3c21",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/sqlite-wal-recovery-pack/verification/search.receipt.json \
  --pack examples/sqlite-wal-recovery-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-a9cdb45e147d5af89794dad75bc9402a103c8fdc3683988647ad8bbaa25e4243",
  "pack": {
    "byteSha256": "d81dee65194ee38d796ab56f222a682ebe8852beba0dd95d22fe8d7a4b4dfb4a",
    "stateRoot": "sha256-1316ccf19eabea7960f9a784deee25a079c75f19169a778f00a883a980df3c21"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
