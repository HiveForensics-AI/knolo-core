---
name: bullmq-idempotent-retries-and-cleanup
description: Bound BullMQ Redis memory growth and safely handle retries with deterministic jobIds, jittered backoff, and removeOnComplete/removeOnFail retention.
---
# Idempotency, Backoff & Redis Memory Bounds

## Queue Hygiene
- Always pass `removeOnComplete: { age: 86400, count: 1000 }` and `removeOnFail: { age: 604800, count: 5000 }` in `defaultJobOptions` so completed/failed job payloads do not exhaust Redis memory over weeks.
- Use deterministic `jobId` keys (without colons `:`, which conflict with BullMQ Redis key delimiters) for natural deduplication, and make job handlers idempotent on external side effects.
- Use exponential backoff with jitter (`backoff: { type: 'exponential', delay: 2000, jitter: 0.2 }`) and throw `UnrecoverableError` for deterministic 4xx validation failures.
