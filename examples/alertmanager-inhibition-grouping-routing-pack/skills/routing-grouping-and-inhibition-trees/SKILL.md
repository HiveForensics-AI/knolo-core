---
name: routing-grouping-and-inhibition-trees
description: Eliminate paging storms when an entire cluster or node goes offline.
---
# Hierarchical Alert Grouping & Root-Cause Inhibition Rules

## Operational Guidance
- Structure Alertmanager route trees with explicit group_by (alertname, cluster, service), group_wait: 30s, group_interval: 5m, and repeat_interval: 4h so related failures arrive as one actionable incident.
- Define inhibit_rules so critical cluster-down or node-down alerts suppress cascading warning/pod-crash notifications for the same target.
