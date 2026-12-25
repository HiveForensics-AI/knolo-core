# PostgreSQL Logical Replication, Zero-Downtime Upgrades & Slot Monitoring Knowledge Pack

Original Apache-2.0 engineering runbook covering PostgreSQL logical replication slots, WAL disk-full prevention, DDL lock avoidance, and sequence cutover runbooks.

## Included Skills
- `logical-replication-slots-and-wal-caps` - Logical Replication Slots, max_slot_wal_keep_size & Lag Alerts
- `zero-downtime-major-upgrade-cutover` - Zero-Downtime Major Version Cutover & Sequence Synchronization
- `zero-lock-ddl-migrations` - Lock-Timeout Guarded Migrations & Concurrent Index Builds

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fc00b915d8a6771dcabd486ee3eacc2fe5824900b7094595f5d82b4adaca9a20`)
- Verified `stateRoot`: `sha256-552ab9b35e6815d95aa2b2546045a3bc4cef11f676adb0b1cc8f71cca780d6af`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/postgres-logical-replication-zero-downtime-pack/build.mjs
node examples/postgres-logical-replication-zero-downtime-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
