# PostgreSQL MVCC Autovacuum, Transaction ID Wraparound & WAL Durability Knowledge Pack

Apache-2.0 DBA reference pack for PostgreSQL autovacuum tuning, XID wraparound prevention, checkpoint/WAL sizing, and safe online schema migrations.

## Included Skills
- `postgres-autovacuum-wraparound` - PostgreSQL Autovacuum Tuning & FreezeWraparound Protection
- `postgres-wal-checkpoints-replication` - PostgreSQL WAL Sizing, Checkpoints & Replication Slot Hygiene
- `postgres-online-migrations-locks` - PostgreSQL Zero-Downtime Migrations, Lock Timeouts & Concurrent Indexes

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 76fd7aa692795fdba53a86f0c8a88e54a257d41817a9ce0d543dcb6b2a1f47d2`)
- Verified `stateRoot`: `sha256-6aeab2d4bb0e329362e547f5cba33eea88523f355b4490dca7c591f5ea691f7e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/postgresql-vacuum-mvcc-wal-pack/build.mjs
node examples/postgresql-vacuum-mvcc-wal-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
