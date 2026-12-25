---
name: dist-exponential-backoff-jitter-saga
description: Stopping retry storms with full jitter, bounded retry budgets, and idempotent Saga compensating actions.
---

# Full-Jitter Exponential Backoff, Circuit Breakers & Compensatable Sagas

## Resilient Orchestration
- Always combine capped exponential backoff with **full jitter** (`random(0, min(cap, base * 2^attempt))`) so thousands of clients recovering from an outage do not synchronize into repeating thundering herds.
- Design Saga compensating transactions to be idempotent and retriable, and place pivot transactions (non-compensatable steps like external payouts) strictly after all reversible reservations succeed.
