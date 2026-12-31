# pgloader Automated MySQL/SQLite/CSV to PostgreSQL Migrations, Deterministic Type Casting & Batch Tuning Pack

Original Apache-2.0 engineering runbook covering pgloader declarative .load scripts, explicit MySQL->Postgres type casting rules, prefetch/worker sizing, and zero-date hygiene.

## Included Skills
- `explicit-casting-rules-and-zero-date-hygiene` - Deterministic Type Casting & MySQL Zero-Date Cleanup
- `batch-memory-workers-and-index-deferral` - Worker Concurrency, Batch Sizing & Deferred Index Builds
- `reject-logs-and-post-migration-constraints` - Reject File Audits & Post-Migration Constraint Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d72da6b0e2a14030fd412c7b561d2faa42abf03464b4eeea4f2dc4b805a740e4`)
- Verified `stateRoot`: `sha256-6b43d3220561c26d194bcb1d67faf7196cbf46d51febbdf5fab440187ad3c99c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgloader-mysql-sqlite-to-postgres-migration-pack/build.mjs
node examples/pgloader-mysql-sqlite-to-postgres-migration-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
