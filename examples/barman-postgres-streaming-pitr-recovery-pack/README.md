# EDB Barman PostgreSQL Streaming WAL Archiving, Retention Policies & Verified PITR Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Barman pg_receivewal streaming slots, rsync/postgres parallel backups, retention/redundancy windows, and automated recovery tests.

## Included Skills
- `streaming-wal-and-replication-slots` - Barman Streaming WAL Archiving & Replication Slot Guardrails
- `parallel-backups-and-retention-windows` - Parallel Base Backups, Compression & Recovery-Window Retention
- `cloud-wal-shipping-and-automated-recover` - Off-Site barman-cloud Shipping & Automated PITR Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d754463bd7b4748ae7e3808a217e795abad462824d2784b72db6526c507252d3`)
- Verified `stateRoot`: `sha256-79b5f189e95515c4c824343b49fa2a59e92256ddbbc86b0598f03c72240f467e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/barman-postgres-streaming-pitr-recovery-pack/build.mjs
node examples/barman-postgres-streaming-pitr-recovery-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
