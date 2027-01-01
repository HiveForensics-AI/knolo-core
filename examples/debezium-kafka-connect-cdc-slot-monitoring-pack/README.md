# Debezium CDC Replication Slot Guardrails, Incremental Snapshots & Outbox Pack

Original Apache-2.0 engineering runbook covering Debezium PostgreSQL WAL slot lag prevention, heartbeat queries, signaling incremental snapshots, and Outbox routing.

## Included Skills
- `replication-slot-wal-guardrails` - PostgreSQL Replication Slot & WAL Bloat Prevention
- `incremental-snapshots-and-outbox-pattern` - Signal-Driven Incremental Snapshots & Transactional Outbox

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 333fe3641211f677b7c55635b505eae8175cc853f768321dcad9ce3f8ca90b1e`)
- Verified `stateRoot`: `sha256-589dae5d241008dfe1b5a6f4ce6f679bcdd376d0e3eb3f536b319dae21efd123`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/debezium-kafka-connect-cdc-slot-monitoring-pack/build.mjs
node examples/debezium-kafka-connect-cdc-slot-monitoring-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
