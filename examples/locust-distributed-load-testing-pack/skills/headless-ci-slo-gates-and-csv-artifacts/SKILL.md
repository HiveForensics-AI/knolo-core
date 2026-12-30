---
name: headless-ci-slo-gates-and-csv-artifacts
description: Run Locust headless in CI with custom quitting listeners that fail builds on p95/p99 latency or error-rate breaches.
---
# Headless CI SLO Assertions & Reproducible CSV Reports

## Operational Guidance
- Execute locust --headless --expect-workers N --run-time 5m --csv results/run --only-summary and attach a quitting listener that sets process_exit_code = 1 when fail_ratio > 0.005 or p99 > 400ms.
- Normalize dynamic URL paths with name='/api/orders/[id]' on self.client.get(...) so per-ID cardinality does not blow up Locust master memory or fragment percentile aggregation.
