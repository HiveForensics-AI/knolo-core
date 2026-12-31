# Apache Ballista Distributed Arrow/DataFusion Query Execution, Scheduler/Executor Tuning & Flight Shuffle Pack

Original Apache-2.0 engineering runbook covering Apache Ballista distributed SQL scheduling, Arrow Flight shuffle I/O, executor concurrency/spill sizing, and Parquet partitioning.

## Included Skills
- `scheduler-state-and-executor-slot-sizing` - Executor Slot Sizing & Scheduler Metadata Durability
- `nvme-shuffle-storage-and-arrow-flight-tls` - NVMe Shuffle Work Directories & Arrow Flight Security
- `parquet-partition-pruning-and-memory-caps` - Parquet Input Layout & Executor Memory Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b72e9f130ad6d473fda68fd762d0729df0bb356c112ed959d839d9ceac35b165`)
- Verified `stateRoot`: `sha256-475ef15d1d9c3520bb03a6ceede47b348215e3b33f3b655319797442899ca961`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-ballista-distributed-datafusion-sql-pack/build.mjs
node examples/apache-ballista-distributed-datafusion-sql-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
