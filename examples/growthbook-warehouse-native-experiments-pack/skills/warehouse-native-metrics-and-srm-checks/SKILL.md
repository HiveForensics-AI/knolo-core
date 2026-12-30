---
name: warehouse-native-metrics-and-srm-checks
description: Compute experiment metrics directly in BigQuery/Snowflake/ClickHouse/Postgres with SRM and guardrail alerts.
---
# Warehouse-Native Metric Hygiene & Sample-Ratio-Mismatch Guards

## Operational Guidance
- Log clean immutable experiment exposure events (experiment_id, variation_id, user_id, timestamp) into your data warehouse with a dedicated read-only GrowthBook SQL user rather than trusting ad-hoc frontend counts.
- Never ship an experiment winner when GrowthBook reports a Sample Ratio Mismatch (SRM) warning or guardrail-metric degradation (latency, crash rate, refund rate); diagnose assignment-trigger bias first.
