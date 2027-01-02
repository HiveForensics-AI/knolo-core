# Debezium Watermarked Incremental Snapshots & Resumability

## Operational Rules
- Use Debezium's signaling table and incremental snapshot mode (`execute-snapshot`) instead of blocking initial snapshots when backfilling multi-terabyte production tables so WAL streaming continues uninterrupted.
- Size `incremental.snapshot.chunk.size` conservatively (for example 1,024 to 4,096 rows) to avoid long read locks or IOPS spikes on primary replicas.
- Ensure every table captured via incremental snapshot has a stable primary key so chunk boundary pagination stays deterministic and resumable across connector restarts.
- Store Kafka Connect offsets and schema history topics with `cleanup.policy=compact` and replication factor >= 3 so DDL history is never lost on broker rotation.

## Verification Checklist
- Confirm the schema history topic uses `cleanup.policy=compact` and infinite retention (`retention.ms=-1`).
- Test pausing and resuming an incremental snapshot via the signaling table in staging.\n