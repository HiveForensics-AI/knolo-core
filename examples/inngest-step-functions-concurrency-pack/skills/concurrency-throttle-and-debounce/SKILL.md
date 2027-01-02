---
name: concurrency-throttle-and-debounce
description: Prevent noisy-neighbor queue starvation using scoped Inngest concurrency keys, rate limits, and debounce windows.
---
# Per-Tenant Concurrency Limits, Throttling & Event Debouncing

## Fair Multi-Tenant Scheduling
- Partition `concurrency: [{ limit: 5, key: 'event.data.tenantId' }]` so one tenant bursting 10,000 webhook events cannot starve background jobs for other tenants.
- Pair `throttle` (for third-party API rate caps) and `debounce` (for rapid document saves) with explicit `cancelOn` events to stop obsolete runs cleanly.
