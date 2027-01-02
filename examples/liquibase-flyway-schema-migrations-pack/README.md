# Flyway & Liquibase Checksum Integrity, Lock-Safe DDL & Multi-Instance Migration Locks Knowledge Pack

Database schema evolution practices for Flyway/Liquibase immutable migrations, pre-deploy CI jobs, lock timeouts, and safe rollback/expand-contract patterns.

## Included Skills
- `flyway-liquibase-immutability-and-checksums` - Immutable Applied Migrations, Checksum Validation & Out-of-Order Prevention
- `flyway-liquibase-lock-safe-ddl-patterns` - Expand-Contract DDL, lock_timeout Guards & Non-Transactional Concurrent Indexes
- `flyway-liquibase-stale-locks-and-dry-runs` - Stale Lock Recovery, Pre-Deploy SQL Dry Runs & Rollback Testing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f7c7c25b847f25ed820929f38afdc2f2eb9cbb5acfaf0d09fd498864a61017d2`)
- Verified `stateRoot`: `sha256-29e999a70ed61a1348ed2330aa103e7186f50bdb03593e49cf27f016c723e914`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/liquibase-flyway-schema-migrations-pack/build.mjs
node examples/liquibase-flyway-schema-migrations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
