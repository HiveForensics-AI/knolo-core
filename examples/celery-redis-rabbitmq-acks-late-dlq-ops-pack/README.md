# Celery Distributed Task Queues, acks_late Idempotency, Visibility Timeout & Routing Pack

Original Apache-2.0 engineering runbook covering Celery task_acks_late, Redis visibility_timeout pitfalls, queue isolation by SLA, and worker memory leak recycling.

## Included Skills
- `acks-late-idempotency-and-visibility-timeout` - acks_late Idempotency & Redis visibility_timeout Traps
- `queue-isolation-and-worker-recycling` - Dedicated SLA Queue Routing & Max-Tasks-Per-Child Recycling

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e4013f956e1ba9f9da39529cc1a0ee13c7c2290c042f6190e7c11db6f1124d43`)
- Verified `stateRoot`: `sha256-f798dab5627e26cbf84ae187f16669c266956e945d6b77bde6accba0158ed09b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/celery-redis-rabbitmq-acks-late-dlq-ops-pack/build.mjs
node examples/celery-redis-rabbitmq-acks-late-dlq-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
