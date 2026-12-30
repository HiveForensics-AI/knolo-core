# Presto Distributed SQL Resource Groups, Spill-to-Disk Memory Guardrails & Connector Pushdown Knowledge Pack

Original Apache-2.0 engineering runbook covering Presto coordinator/worker heap sizing, resource-group concurrency queues, disk spilling, and Hive/Iceberg/Parquet pushdown.

## Included Skills
- `resource-groups-and-query-isolation` - Presto Resource Groups & Interactive/Batch Queue Isolation
- `jvm-memory-pools-and-spill-to-disk` - Worker Heap Calibration & Safe NVMe Spill-to-Disk
- `parquet-partition-pruning-and-broadcast-joins` - Partition Pruning, Dynamic Filtering & Join Distribution Audits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7032f07ecc31c563ea6dc514a1b79ed71915178e177d4ccb7c78f8c77097172c`)
- Verified `stateRoot`: `sha256-75e41e496550a2fdc425d7eb379fc7da22f475cbd81ceb7843808780d75b0367`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/presto-distributed-sql-spill-resource-groups-pack/build.mjs
node examples/presto-distributed-sql-spill-resource-groups-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
