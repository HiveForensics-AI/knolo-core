# PeerDB PostgreSQL Logical-Replication CDC, Parallel Initial Snapshots & ClickHouse/Snowflake Mirrors Knowledge Pack

Original Apache-2.0 engineering runbook covering PeerDB PostgreSQL publication/slot safety, parallel initial-load chunking, ClickHouse ReplacingMergeTree dedup, and lag alerts.

## Included Skills
- `postgres-publication-and-slot-safety` - PostgreSQL Logical Publication Scoping & WAL Slot Protection
- `parallel-initial-snapshot-and-batch-tuning` - OLTP-Safe Parallel Snapshots & CDC Flush Window Sizing
- `clickhouse-replacing-mergetree-dedup` - ClickHouse ReplacingMergeTree Deduplication & Soft-Delete Queries

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5b6f842b29bb29b7fb81e05ef4afb47027f3bd24176dbde2a3ff1035132c2af3`)
- Verified `stateRoot`: `sha256-0ae3e45ea5be95541fcd6befa033abd4d741712de6a1ffd0158398b67c3302d0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/peerdb-postgres-cdc-clickhouse-mirror-pack/build.mjs
node examples/peerdb-postgres-cdc-clickhouse-mirror-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
