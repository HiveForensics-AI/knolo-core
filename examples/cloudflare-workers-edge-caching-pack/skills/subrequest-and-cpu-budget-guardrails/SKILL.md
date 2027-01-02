---
name: subrequest-and-cpu-budget-guardrails
description: Prevent subrequest exhaustion, memory OOMs, and cascading retries in edge Workers.
---
# Worker Subrequest Quotas, Streaming & Error Isolation

## Subrequest & Memory Budgets
- Track outbound `fetch()` calls per invocation (50 free / 1000 paid subrequests) and batch KV/R2 lookups rather than issuing N+1 fan-out calls inside loops.
- Stream large R2 or upstream bodies directly through `TransformStream` instead of buffering with `await response.arrayBuffer()` inside the 128 MB isolate heap.
- Cap retry attempts with jittered backoff and retry only idempotent methods (`GET`, `HEAD`, `PUT` with idempotency key) on transient `502/503/504` responses.
