# Feldera Incremental SQL View Maintenance (DBSP), Kafka/Delta Connectors & Bounded Memory Knowledge Pack

Original Apache-2.0 engineering runbook covering Feldera DBSP incremental materialized views, LATENESS watermarks, Kafka/Delta Lake connectors, and fault-tolerant checkpoints.

## Included Skills
- `lateness-annotations-and-bounded-state` - SQL LATENESS Watermarks & Incremental State Garbage Collection
- `kafka-delta-connectors-and-backfill` - Typed Kafka/Debezium CDC & Delta Lake Connector Operations
- `storage-spilling-and-checkpoint-recovery` - NVMe State Spilling & Deterministic Pipeline Checkpoints

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3f7c7c15e817daf617261dbf3c6d0fc80f9bbf1722404449e97bd5df7acd9178`)
- Verified `stateRoot`: `sha256-fcd201823e8c53052b33f1229798253f96c556d392b553d51e121d3ce9cd5680`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/feldera-incremental-sql-dbsp-streaming-pack/build.mjs
node examples/feldera-incremental-sql-dbsp-streaming-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
