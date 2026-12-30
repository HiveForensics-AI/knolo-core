# Asynq Go Redis Distributed Task Queues, Priority Weights, Task Aggregation & Graceful Shutdown Knowledge Pack

Original Apache-2.0 engineering runbook covering Asynq strict/weighted queue priorities, unique TTL deduplication, deadline/timeout bounds, and Redis persistence safety.

## Included Skills
- `weighted-priority-queues-and-uniqueness` - Weighted Priority Queues & Idempotent Task Uniqueness
- `timeouts-deadlines-and-retry-skip` - Bounded Task Timeouts & Non-Retryable Error Handling
- `redis-noeviction-and-graceful-shutdown` - Dedicated noeviction Redis & Zero-Drop Worker Shutdown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f9f21e2d82f47e30fcd5f0b6a4c6dd537917ea8c2d6be684781b7c3d4ef995a3`)
- Verified `stateRoot`: `sha256-b6d6a74a96aef1c05d9d453d3c7af5eadc380bd509074bb3ed6dfd689fb7292f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/asynq-go-redis-distributed-queues-pack/build.mjs
node examples/asynq-go-redis-distributed-queues-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
