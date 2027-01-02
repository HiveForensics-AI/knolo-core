# ClickHouse Streaming Ingestion, Materialized Views & Deduplication Knowledge Pack

Original Apache-2.0 engineering runbook covering ClickHouse Kafka Engine error queues, AggregatingMergeTree state combinators, ReplacingMergeTree FINAL tuning, and async inserts.

## Included Skills
- `materialized-view-chain-and-null-tables` - ClickHouse Materialized View Triggers, Null Landing Tables & Error Handling
- `aggregating-mergetree-and-state-combinators` - AggregatingMergeTree -State/-Merge Combinators & Cardinality Control
- `async-inserts-and-replacing-mergetree` - Asynchronous Inserts, Batch Sizing & ReplacingMergeTree Deduplication

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f7fc5fe4309ff21c4df4e87dbe693aa80244d85ce1e87daafd6cfa0a7803fcbf`)
- Verified `stateRoot`: `sha256-be1ad9f85860a4086b8788e0cd3af5a6c5d9e20aa7284bd736229e2b84575912`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/clickhouse-kafka-materialized-views-pack/build.mjs
node examples/clickhouse-kafka-materialized-views-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
