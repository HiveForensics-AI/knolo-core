# DuckLake SQL-Catalog Open Lakehouse on Parquet, ACID Snapshots & Zero-JSON Metadata Ops Knowledge Pack

Original Apache-2.0 engineering runbook covering DuckLake PostgreSQL/SQLite metadata catalogs, immutable S3 Parquet data files, time-travel snapshots, and compaction.

## Included Skills
- `transactional-sql-catalog-and-s3-data` - PostgreSQL ACID Catalogs & Immutable S3 Parquet Data Layers
- `small-file-compaction-and-inlined-data` - Small-File Compaction & Data-Inlining Optimization
- `time-travel-snapshots-and-file-expiry` - ACID Time-Travel Audits & Safe Snapshot Expiration

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ffd9b8988b2fec5a46c391983f28bf8aac631f5f4811ce3e1ba8f3a98992101d`)
- Verified `stateRoot`: `sha256-d3b09fffec56effc5dcead4c91bf3ffc7dde3886d57badc6bf051e9bb2f8dbff`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ducklake-sql-catalog-parquet-lakehouse-pack/build.mjs
node examples/ducklake-sql-catalog-parquet-lakehouse-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
