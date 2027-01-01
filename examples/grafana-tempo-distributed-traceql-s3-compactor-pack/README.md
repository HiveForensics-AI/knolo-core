# Grafana Tempo Distributed Tracing, S3 Parquet/vParquet4 Blocks, TraceQL & Metrics-Generator Pack

Original Apache-2.0 engineering runbook covering Grafana Tempo microservices sizing, S3 block compaction, TraceQL search tuning, and span-metrics generation.

## Included Skills
- `ingester-wal-and-s3-block-compaction` - Ingester WAL Durability & S3 Block Compactor Sizing
- `traceql-query-frontend-and-overrides` - Query Frontend Sharding, Caching & Per-Tenant Limits
- `memberlist-ring-and-rollout-hygiene` - Memberlist Hash Ring Stability & Safe Ingester Rollouts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 079c2ccd881d4c483b6d4787d31fef859201911dd2ca7a05e1dbd21e68525cbd`)
- Verified `stateRoot`: `sha256-1085c3b4bb527f6c8598cbb9a64e55f3a84470a2bc5f84ea60189490056be793`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/grafana-tempo-distributed-traceql-s3-compactor-pack/build.mjs
node examples/grafana-tempo-distributed-traceql-s3-compactor-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
