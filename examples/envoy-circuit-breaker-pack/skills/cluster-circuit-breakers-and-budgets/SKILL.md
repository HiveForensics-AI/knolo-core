# Envoy Cluster Circuit Breakers and Retry Budgets

Envoy circuit breakers operate per cluster priority (`DEFAULT`, `HIGH`) as local fast-fail caps that stop cascading queue buildup before upstream pools collapse.

## Core thresholds and what each guards

- `max_connections`: caps active TCP/HTTP1 connections to an upstream cluster (default 1024); exceeding it triggers immediate `503` with `UO` / `overflow` (`upstream_rq_pending_overflow`).
- `max_pending_requests`: caps HTTP requests queued waiting for a connection or HTTP/2 stream; size this conservatively (for example 2x normal concurrency, not tens of thousands) so callers fail fast instead of sitting in unbounded queues past their deadlines.
- `max_requests`: caps total in-flight HTTP/2 or HTTP/3 requests across all connections to the cluster.
- `max_retries` vs `retry_budget`: prefer `retry_budget` (`budget_percent: 20`, `min_retry_concurrency: 3`) over a static `max_retries` integer so retry storms automatically throttle proportional to active traffic volume when an upstream degrades.

## Telemetry to alert on

- Track `cluster.<name>.upstream_rq_pending_overflow`, `upstream_cx_overflow`, `upstream_rq_retry_overflow`, and `circuit_breakers.default.rq_open` (gauge `1` when tripped) to distinguish true upstream latency from local Envoy shedding.
