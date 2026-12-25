# ClickHouse MergeTree Partitioning, Mutations & Materialized Views Knowledge Pack

Apache-2.0 engineering reference pack for ClickHouse MergeTree primary keys, part-count hygiene, ReplacingMergeTree deduplication, and projection/MV tuning.

## Included Skills
- `clickhouse-mergetree-keys-parts` - ClickHouse MergeTree Ordering Keys & TooManyParts Prevention
- `clickhouse-replacing-mutations` - ClickHouse ReplacingMergeTree, Lightweight Deletes & Mutations
- `clickhouse-mv-projections-keeper` - ClickHouse Materialized Views, Projections & Keeper Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2cd90320f55db2d46740b2dd02dcc6e780ce1a663e5bb229645ff59c497f206e`)
- Verified `stateRoot`: `sha256-6633c32eecd15f3cbf187ee8a3521b220a2567f19f0d6dcf73d83aba645838c6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/clickhouse-mergetree-mutations-pack/build.mjs
node examples/clickhouse-mergetree-mutations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
