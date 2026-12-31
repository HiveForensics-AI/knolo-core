---
name: unique-job-keys-and-queue-isolation
description: Use Oban unique constraints and separate latency-sensitive queues from slow batch queues.
---
# Oban Unique Constraints & Priority Queue Isolation

## Operational Guidance
- Configure unique: [period: ..., keys: [...], states: [:available, :scheduled, :executing]] on deduplicated workers and keep args small JSON maps (IDs, not full payloads) so uniqueness hashes stay fast.
- Separate fast user-facing queues (mailers, webhooks) from CPU/IO-heavy queues (exports, llm_batch) with explicit concurrency limits so batch backlogs cannot starve interactive jobs.
