# Citus Distributed PostgreSQL Sharding, Reference Tables & Online Rebalancer Knowledge Pack

Original Apache-2.0 engineering runbook covering Citus distribution column selection, co-located joins, reference-table replication, and zero-downtime shard rebalancing.

## Included Skills
- `distribution-column-and-colocation` - Citus Distribution Key Design & Co-Located Join Execution
- `online-shard-rebalancer-and-skew` - Online Shard Rebalancing & Hot-Tenant Isolation
- `adaptive-executor-and-connection-pooling` - Adaptive Executor Concurrency & Coordinator Pool Sizing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 32619632db22bf74ff5f24df6612a44cfebf68d4b23317a92a1dfd7fd2eae43f`)
- Verified `stateRoot`: `sha256-a5edf1921198d1fa152d1cb549b94b1c475f8968d3b480bef7923fe378616939`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/citus-distributed-postgres-sharding-pack/build.mjs
node examples/citus-distributed-postgres-sharding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
