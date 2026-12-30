---
name: reserve-for-timeouts-and-idempotent-retries
description: Tune Faktory reserve_for durations and retry counts cleanly while keeping every worker handler idempotent.
---
# Safe reserve_for Leases & Idempotent Retry Design

## Operational Guidance
- Set job reserve_for comfortably above p99 task execution time (default 1800s; lower for fast API jobs) and implement graceful worker SIGTERM draining so Faktory neither prematurely re-queues active jobs nor leaves crashed jobs stuck for hours.
- Design every Faktory job handler to be idempotent on business transaction keys because at-least-once delivery can replay a job if a worker loses network connectivity immediately after completing side effects.
