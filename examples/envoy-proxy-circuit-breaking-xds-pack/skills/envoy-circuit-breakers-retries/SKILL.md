---
name: envoy-circuit-breakers-retries
description: Sizing Envoy max_connections, max_pending_requests, retry_budget, and per-try timeouts to prevent retry storms.
---

# Envoy Cluster Circuit Breakers & Retry Budgets

## Preventing Retry Amplification
- Always set an explicit retry_budget (budget_percent: 20, min_retry_concurrency: 3) alongside max_retries on every upstream cluster so partial brownouts cannot trigger 3x-5x retry storms.
- Pair route-level timeout with a tighter retry_policy.per_try_timeout and restrict retry_on to idempotent failures (connect-failure, refused-stream, reset) unless the endpoint guarantees idempotency keys.
- Tune circuit_breakers.thresholds (max_connections, max_pending_requests, max_requests) from measured p99 concurrency and alert on upstream_rq_pending_overflow.
