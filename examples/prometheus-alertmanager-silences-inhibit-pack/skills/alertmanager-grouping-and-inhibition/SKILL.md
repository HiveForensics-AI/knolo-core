---
name: alertmanager-grouping-and-inhibition
description: Stop cascading alert storms in Prometheus Alertmanager using logical group_by labels, tuned grouping timers, and inhibit_rules.
---
# Alertmanager Grouping & Inhibition Hygiene

## Noise Reduction Rules
- Group alerts in `alertmanager` by `group_by: ['alertname', 'cluster', 'service']` (never by high-cardinality `pod` or `instance` alone) with `group_wait: 30s`, `group_interval: 5m`, and `repeat_interval: 4h` so a 30-pod node failure produces **one** concise page instead of 30.
- Define `inhibit_rules` so `severity: critical` (e.g. `NodeDown` or `ClusterUnreachable`) suppresses lower-severity `warning` symptoms sharing the same `cluster` and `node` labels.
- Validate every routing tree edit in CI using `amtool check-config alertmanager.yml` and `amtool config routes test` with synthetic label fixtures.
