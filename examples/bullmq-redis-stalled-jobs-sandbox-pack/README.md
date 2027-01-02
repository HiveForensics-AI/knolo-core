# BullMQ Sandboxed Processors, Stalled-Job Locks & Backoff Rate Limiting Knowledge Pack

Node.js background job reliability patterns for BullMQ Redis persistence, lockDuration/stalledInterval tuning, sandboxed CPU workers, and idempotent retries.

## Included Skills
- `bullmq-lock-duration-and-stalled-recovery` - lockDuration Tuning, Sandboxed CPU Workers & Avoiding False Stalls
- `bullmq-idempotent-retries-and-cleanup` - Deterministic jobId Deduplication, Exponential Backoff & removeOnComplete Caps
- `bullmq-graceful-shutdown-and-connections` - Graceful worker.close(), Connection Pooling & FlowProducer Patterns

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8c5004137e03d81869c2874fc83ff34ede59de22b354ff47695aed8becaa13e5`)
- Verified `stateRoot`: `sha256-1bdd274edcc32bef63148e36bc8f69f0403b60531890cfccf7b1c8514da26ed4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bullmq-redis-stalled-jobs-sandbox-pack/build.mjs
node examples/bullmq-redis-stalled-jobs-sandbox-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
