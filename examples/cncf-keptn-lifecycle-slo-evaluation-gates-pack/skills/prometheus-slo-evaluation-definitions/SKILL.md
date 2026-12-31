---
name: prometheus-slo-evaluation-definitions
description: Define KeptnMetric and KeptnEvaluationDefinition SLO gates against Prometheus/Mimir error-rate and latency queries.
---
# Automated Prometheus/Mimir SLO Release Evaluations

## Operational Guidance
- Create KeptnMetricsProvider resources pointing to Prometheus/Mimir/Thanos and declare KeptnEvaluationDefinitions checking p99 latency and 5xx error budgets over the canary window before approving promotion.
- Keep evaluation PromQL queries scoped strictly by namespace, workload, and version labels with sane fallback/no-data behavior so low-traffic services do not fail spuriously.
