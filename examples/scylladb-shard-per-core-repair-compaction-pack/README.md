# ScyllaDB Shard-per-Core I/O Tuning, Incremental Compaction & Repair Pack

Original Apache-2.0 engineering runbook covering ScyllaDB iotune NVMe calibration, ICS compaction, Scylla Manager scheduled repairs, and partition-size guardrails.

## Included Skills
- `iotune-seastar-sharding-and-partition-hygiene` - Seastar Shard-per-Core I/O Calibration & Large Partition Guardrails
- `incremental-compaction-and-manager-repair` - ICS Compaction Strategy & Automated Token-Range Repairs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 11c2e49a004245d4b553c211d9259d649d71b20c78866af5cccb29d236be639e`)
- Verified `stateRoot`: `sha256-7d42ddf314f1c3a237c79f039421ce24ec3177987c40eeaea77b307fdd1d4977`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/scylladb-shard-per-core-repair-compaction-pack/build.mjs
node examples/scylladb-shard-per-core-repair-compaction-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
