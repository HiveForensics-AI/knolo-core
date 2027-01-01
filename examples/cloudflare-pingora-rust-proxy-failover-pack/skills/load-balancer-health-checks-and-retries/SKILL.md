---
name: load-balancer-health-checks-and-retries
description: Combine pingora-load-balancing Consistent/RoundRobin selectors with bounded retry budgets.
---
# LoadBalancer Active Health Checks & Idempotent Retries

## Operational Guidance
- Attach TcpHealthCheck or HttpHealthCheck background services to LoadBalancer pools with conservative consecutive_failure/success thresholds to drain sick origins cleanly.
- Restrict fail_to_proxy retries to idempotent methods (GET/HEAD/OPTIONS) and cap max retries per request to avoid retry amplification storms.
