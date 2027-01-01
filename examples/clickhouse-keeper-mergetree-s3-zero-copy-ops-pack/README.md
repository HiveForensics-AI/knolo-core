# ClickHouse Production Operations, ClickHouse Keeper, MergeTree Partitioning & TTL Tiering Pack

Original Apache-2.0 engineering runbook covering ClickHouse Keeper 3-node Raft, MergeTree ORDER BY/PARTITION BY design, avoiding Too Many Parts, and S3 tiered TTL.

## Included Skills
- `mergetree-ordering-and-too-many-parts` - MergeTree ORDER BY/PARTITION BY & Batch Insert Discipline
- `clickhouse-keeper-and-replicated-tables` - ClickHouse Keeper 3-Node Raft & ReplicatedMergeTree HA
- `s3-ttl-tiering-and-query-quotas` - S3 Cold Storage TTL Tiering & Per-User Memory Quotas

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8c171475207fc04feab492829af7bdee35e25f94f4783534d0d34691a3b8fd70`)
- Verified `stateRoot`: `sha256-591429e4aa341e0c17b7f42788f5258b7ad60e89c1e60d9096ed7aeddcbaf8eb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/clickhouse-keeper-mergetree-s3-zero-copy-ops-pack/build.mjs
node examples/clickhouse-keeper-mergetree-s3-zero-copy-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
