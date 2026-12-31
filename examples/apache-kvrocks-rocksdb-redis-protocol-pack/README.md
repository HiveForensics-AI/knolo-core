# Apache Kvrocks Disk-Backed Redis Protocol Store, RocksDB Compaction, Slot Migration & Cluster Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Apache Kvrocks RocksDB column-family tuning, Redis Cluster slot migration, bgsave/backup pipelines, and memory/SSD balance.

## Included Skills
- `rocksdb-block-cache-and-write-buffer-sizing` - RocksDB Block Cache, Write Buffers & Compaction Concurrency
- `cluster-topology-and-online-slot-migration` - Kvrocks Cluster Topology & Online Slot Migration Hygiene
- `incremental-checkpoints-and-compaction-ttl` - RocksDB Checkpoint Backups & TTL Compaction Reclamation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b222668d46de8ddab4ba25eb021317c86e1975de49397600bedf06073071d402`)
- Verified `stateRoot`: `sha256-cf0bb2e2b3e34e9c62fd14f60d56972437e5122b17652297e42ad6b73cf354bb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-kvrocks-rocksdb-redis-protocol-pack/build.mjs
node examples/apache-kvrocks-rocksdb-redis-protocol-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
