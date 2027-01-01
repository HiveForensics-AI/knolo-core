# Temporal Durable Execution Determinism, Worker Versioning, History Limits & Persistence Pack

Original Apache-2.0 engineering runbook covering Temporal workflow determinism rules, Continue-As-New history caps, Cassandra/PostgreSQL shard sizing, and worker task queues.

## Included Skills
- `determinism-versioning-and-continue-as-new` - Replay Determinism, Safe Patching & Continue-As-New Caps
- `task-queue-tuning-and-persistence-shards` - Task Queue Poller Sizing & Persistence Shard Planning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cc09f60d6646c9aa509fb06ba7fe7a29a852c8489c07658e5e87ad0361f682b4`)
- Verified `stateRoot`: `sha256-99e9ff939bbf7d44ab4af2ccfeeb05e2bb1b7361312a94cfd9baf2f421dd11bc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/temporal-workflow-determinism-history-ops-pack/build.mjs
node examples/temporal-workflow-determinism-history-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
