# MongoDB Replica Set, WiredTiger Cache, Shard Key & Read/Write Concern Pack

Original Apache-2.0 engineering runbook covering MongoDB majority writeConcern, WiredTiger eviction tuning, hashed/compound shard keys, and oplog window sizing.

## Included Skills
- `wiredtiger-cache-and-oplog-sizing` - WiredTiger Cache Pressure & Oplog Window Sizing
- `majority-concern-and-shard-key-cardinality` - Write Concern Majority & Chunk-Balancer Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 76d8d81424a68d8ea5e4234f7b794b67f3579cdbdea29251e137e1cc0400a1f0`)
- Verified `stateRoot`: `sha256-d4bc8e8edcbe14c567adf4ab5cd19ed2e38111a2eda8acace2e5f3a6e8592c74`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mongodb-replica-set-sharding-wiredtiger-ops-pack/build.mjs
node examples/mongodb-replica-set-sharding-wiredtiger-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
