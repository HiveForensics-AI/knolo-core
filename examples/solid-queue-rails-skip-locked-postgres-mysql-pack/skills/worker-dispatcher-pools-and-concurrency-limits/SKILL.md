---
name: worker-dispatcher-pools-and-concurrency-limits
description: Define explicit Solid Queue config/queue.yml worker pools, polling intervals, and limits_concurrency guards.
---
# Worker Pool Isolation, Polling Intervals & Concurrency Guards

## Operational Guidance
- Separate high-priority interactive queues (polling_interval: 0.1s) from low-priority batch queues (polling_interval: 1s) in config/queue.yml so bulk imports cannot block password resets or webhooks.
- Use Rails ActiveJob limits_concurrency(to: 1, key: ->(acct) { acct.id }) to serialize per-tenant background syncs cleanly via Solid Queue's blocked_executions table.
