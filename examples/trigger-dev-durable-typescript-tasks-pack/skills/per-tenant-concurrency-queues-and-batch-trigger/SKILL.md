---
name: per-tenant-concurrency-queues-and-batch-trigger
description: Use Trigger.dev named queues with concurrencyLimit and batchTriggerAndWait to respect downstream rate limits.
---
# Named Concurrency Queues & Rate-Limit-Safe Fan-Out

## Operational Guidance
- Bind LLM or third-party API tasks to a dedicated queue with explicit concurrencyLimit (and per-tenant concurrencyKey) so one large customer backfill cannot starve other tenants or trigger HTTP 429 bans.
- Prefer batchTriggerAndWait with bounded chunk sizes (e.g., 50-100 items) and explicit maxDuration caps so parent orchestrator tasks checkpoint cleanly without holding compute during child execution.
