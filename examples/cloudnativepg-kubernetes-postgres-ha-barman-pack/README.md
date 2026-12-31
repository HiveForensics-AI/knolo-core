# CloudNativePG (CNPG) Kubernetes PostgreSQL Operator, Streaming HA, Barman S3 PITR & Pooler Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering CloudNativePG Cluster CRDs, synchronous replication quorum, Barman Object Store continuous WAL archiving, and PgBouncer Pooler CRDs.

## Included Skills
- `declarative-ha-and-synchronous-quorum` - Declarative CNPG Multi-AZ HA & Quorum Synchronous Replication
- `barman-s3-wal-archiving-and-pitr-drills` - Barman S3 WAL Archiving, VolumeSnapshots & PITR Verification
- `cnpg-pgbouncer-pooler-and-rolling-upgrades` - CNPG PgBouncer Pooler CRDs & Safe Rolling Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f750740d7d57a12360f03465608f6abea644adf9761f9c1941fd42a93ab2704e`)
- Verified `stateRoot`: `sha256-fd00becfd60eb3f9c7f2119655adba7ed3bbfff79f0d29712cce8c7b3f69d1d7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cloudnativepg-kubernetes-postgres-ha-barman-pack/build.mjs
node examples/cloudnativepg-kubernetes-postgres-ha-barman-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
