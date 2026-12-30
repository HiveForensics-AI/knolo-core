---
name: weighted-priority-queues-and-uniqueness
description: Configure Asynq weighted queue priorities (critical/default/low) and asynq.Unique TTL deduplication cleanly.
---
# Weighted Priority Queues & Idempotent Task Uniqueness

## Operational Guidance
- Assign explicit weighted queue maps in asynq.Config (for example critical: 6, default: 3, low: 1 with StrictPriority: false) so urgent payment/webhook jobs get fast slots without starving low-priority maintenance queues permanently.
- Use asynq.Unique(ttl) and asynq.TaskID(id) for deterministic deduplication on scheduled syncs, while sizing Retention(24h) carefully so completed task results do not silently exhaust Redis RAM.
