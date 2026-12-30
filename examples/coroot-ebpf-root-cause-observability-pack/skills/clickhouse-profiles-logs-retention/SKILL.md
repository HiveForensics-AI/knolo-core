---
name: clickhouse-profiles-logs-retention
description: Back Coroot traces, logs, and continuous profiles with TTL-bounded ClickHouse storage and Prometheus.
---
# ClickHouse Signal Retention & Deployment-Change Correlation

## Operational Guidance
- Pair Coroot with Prometheus (15-30d metric retention) and ClickHouse (7-14d trace/log/profile TTLs) so Coroot correlates container image rollouts with sudden CPU flamegraph or error-log regressions automatically.
- Route Coroot deployment-regression and SLO burn-rate alerts into dedicated Slack/PagerDuty channels with suppressed low-severity noise during planned maintenance windows.
