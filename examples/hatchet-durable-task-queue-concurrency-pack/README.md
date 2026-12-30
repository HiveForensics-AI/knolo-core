# Hatchet Distributed Task Queue, Concurrency Keys, Rate Limits & Durable Retries Knowledge Pack

Original Apache-2.0 engineering runbook covering Hatchet DAG workflows, per-tenant concurrency/fairness groups, exponential backoff retries, and worker slot isolation.

## Included Skills
- concurrency-keys-and-fair-scheduling - Per-Tenant Concurrency Limits & Fair-Queue Isolation
- idempotent-steps-and-backoff-retries - Step Timeouts, Exponential Backoff & Non-Retryable Failures
- worker-slots-and-graceful-draining - Worker Slot Sizing, Queue Labels & Graceful SIGTERM Drain

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: a2c6a71ebcbb9962883d5889dd48b2b3949343efff65c676cc9168e240fffb96)
- Verified stateRoot: sha256-187c3138908ea4e43832d2e704fbb7ac605fab180f2895fec2807d9b42f5d118
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/hatchet-durable-task-queue-concurrency-pack/build.mjs
node examples/hatchet-durable-task-queue-concurrency-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
