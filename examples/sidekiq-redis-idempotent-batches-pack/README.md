# Sidekiq Idempotent Workers, Queue Latency Isolation & Redis Memory Sizing Knowledge Pack

Production Ruby background-processing standards for Sidekiq transactional idempotency, dedicated latency queues, and connection pool alignment.

## Included Skills
- `sidekiq-idempotent-args-and-after-commit` - Primitive JSON Args, after_commit Enqueueing & Idempotent Job Design
- `sidekiq-queue-isolation-and-latency-slos` - Queue Latency Isolation, Dedicated Process Pools & Retry Caps
- `sidekiq-redis-noeviction-and-db-pool` - Redis noeviction Isolation, DB Pool Alignment & Graceful TSTP/TERM

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e1c8c065c02601e356a70656feb5ca0ea7391ff03918b428f14fa1815f009efa`)
- Verified `stateRoot`: `sha256-3371fdc2ec67ac238de23fada32152c05185151098f132bfd7bcc1e3b44a06c8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sidekiq-redis-idempotent-batches-pack/build.mjs
node examples/sidekiq-redis-idempotent-batches-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
