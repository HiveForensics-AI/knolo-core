# Apache Druid Segment Granularity, Rollup & Auto-Compaction Knowledge Pack

Original Apache-2.0 engineering runbook covering Apache Druid segment sizing, ingestion rollup cardinality, Historical cache tuning, and MiddleManager/Indexer task slot isolation.

## Included Skills
- `segment-sizing-and-rollup` - Druid Segment Granularity, Rollup Ratios & Dynamic Partitioning
- `kafka-supervisor-and-late-data` - Kafka Indexing Service Supervisors, Task Duration & Late-Message Bounds
- `broker-merge-buffers-and-tiers` - Broker Merge Buffers, Historical Tiering & Query Laning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c0ecfe76fc22de6fa074d4356cd8e0c567df155a809b3751bf9e0679215ea1c4`)
- Verified `stateRoot`: `sha256-16120caff13006cd6eec50dfdc796f672c865a3f7cf3e79ac7094334e1c1681b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-druid-ingestion-compaction-pack/build.mjs
node examples/apache-druid-ingestion-compaction-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
