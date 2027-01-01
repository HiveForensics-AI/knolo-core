# Apache Cassandra Compaction, Tombstone Hygiene & Incremental Repair Pack

Original Apache-2.0 engineering runbook covering Cassandra TWCS/LCS selection, tombstone_failure_threshold audits, nodetool repair, and JVM ZGC/G1GC tuning.

## Included Skills
- `compaction-strategy-and-tombstone-control` - TWCS/LCS Selection & Tombstone Threshold Prevention
- `incremental-repair-and-streaming-throttling` - Nodetool Incremental Repair & Streaming Throughput Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8b79b976b1b85a25badca93cf92536a5c5d822999be329b62de6d2c64e4081c3`)
- Verified `stateRoot`: `sha256-bb8db7155ec1b234afabae32cfa8e8058882fec81e2f052cf3f942cd8623604f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cassandra-tombstone-compaction-nodetool-repair-pack/build.mjs
node examples/cassandra-tombstone-compaction-nodetool-repair-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
