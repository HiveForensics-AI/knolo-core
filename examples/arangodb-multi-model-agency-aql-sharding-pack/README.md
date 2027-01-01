# ArangoDB Multi-Model Cluster, Raft Agency, RocksDB Tuning, SmartGraphs & AQL Profiling Pack

Original Apache-2.0 engineering runbook covering ArangoDB Agency/DB-Server/Coordinator topology, RocksDB cache sizing, shard-key selection, and AQL explain profiling.

## Included Skills
- `agency-raft-and-cluster-topology` - 3-Node Raft Agency & Coordinator/DB-Server Separation
- `rocksdb-memory-and-shard-key-design` - RocksDB Block Cache Sizing & Shard Key Distribution
- `aql-explain-profiling-and-arangodump` - AQL Query Profiling, Indexes & Hot/Logical Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6290e58d4e7e15d8e0652c6c6df98edc3e674223871cf03119c5acbb5122a6b1`)
- Verified `stateRoot`: `sha256-4f9742547ec82a27aaceb328e201fd6547f1002426604692adf09fa029b67a8e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/arangodb-multi-model-agency-aql-sharding-pack/build.mjs
node examples/arangodb-multi-model-agency-aql-sharding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
