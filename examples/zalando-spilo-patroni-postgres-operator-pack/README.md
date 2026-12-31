# Zalando Postgres Operator & Spilo HA PostgreSQL, WAL-G S3 Archiving, Logical Backups & Connection Poolers Pack

Original Apache-2.0 engineering runbook covering Zalando Postgres Operator postgresql CRDs, Spilo Patroni failover, WAL-G S3 PITR cloning, and PgBouncer sidecar pools.

## Included Skills
- `spilo-patroni-ha-and-pod-disruption-budgets` - Spilo Patroni HA Topology & PodDisruptionBudget Safety
- `walg-s3-continuous-archiving-and-clone-drills` - Spilo WAL-G S3 Archiving & Declarative PITR Clone Drills
- `built-in-pgbouncer-and-major-version-upgrades` - Managed PgBouncer Poolers & Safe Major Version Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 40566d822aa6f073440eebece60968fef885164ea24bbdc4651aee4b9b2718db`)
- Verified `stateRoot`: `sha256-4fa65568c2c8e18f6281031e21ac7b053dfa194538ebf2ad10f2558b4ab50caf`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zalando-spilo-patroni-postgres-operator-pack/build.mjs
node examples/zalando-spilo-patroni-postgres-operator-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
