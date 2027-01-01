# Apache Flink RocksDB Incremental Checkpoints, Backpressure & Savepoint Pack

Original Apache-2.0 engineering runbook covering Flink unaligned checkpoints, RocksDB managed memory, Kafka exact-once sinks, and Kubernetes Operator upgrades.

## Included Skills
- `rocksdb-incremental-checkpoints-and-state-ttl` - RocksDB Incremental Checkpointing & Bounded State TTL
- `backpressure-and-exactly-once-sinks` - Unaligned Checkpoints & Two-Phase Commit Sink Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0b93d07c77cac46962a7a5dd724ca07045d281ea25442828cb9d5b5b77c5344f`)
- Verified `stateRoot`: `sha256-35ee564345b4f076a5bd9515d2e997cedf822f2625b312a78f57f3ef8ccd360a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-flink-rocksdb-checkpointing-savepoints-pack/build.mjs
node examples/apache-flink-rocksdb-checkpointing-savepoints-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
