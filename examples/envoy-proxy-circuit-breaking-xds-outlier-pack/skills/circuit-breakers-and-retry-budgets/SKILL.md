---
name: circuit-breakers-and-retry-budgets
description: Stop cascading retry storms before they collapse upstream services.
---
# Circuit Breakers, Retry Budgets & Passive Outlier Ejection

## Operational Guidance
- Configure Envoy cluster circuit_breakers (max_connections, max_pending_requests, max_requests) plus retry_budget (budget_percent: 20) so retries cannot amplify an outage.
- Pair health checks with outlier_detection (consecutive_5xx, base_ejection_time, max_ejection_percent <= 50) to evict degraded pods within seconds.
