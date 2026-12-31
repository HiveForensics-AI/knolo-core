# PowerSync Postgres-to-SQLite Offline-First Sync Engine, Sync Rules Buckets, Write Checkpoints & Conflict Handling Pack

Original Apache-2.0 engineering runbook covering PowerSync PostgreSQL logical publications, bucket Sync Rules cardinality, authenticated backend uploadData mutations, and WAL safety.

## Included Skills
- `sync-rules-bucket-cardinality-and-jwt-claims` - Bounded Sync Rules Buckets & Verified JWT Scoping
- `idempotent-upload-data-and-write-checkpoints` - Idempotent uploadData APIs & Server-Side Authorization
- `postgres-publication-and-wal-slot-monitoring` - Scoped Postgres Publications & Logical Slot WAL Guards

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ce471e9017d1986332160c7dc05398b3d4d479a09fd157f0f24cd663e5a3a2b7`)
- Verified `stateRoot`: `sha256-30cf4f277bd75ec10d1d6b7d1435c5419fb5ba1499ef740c752370272efc08a9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/powersync-postgres-sqlite-offline-sync-pack/build.mjs
node examples/powersync-postgres-sqlite-offline-sync-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
