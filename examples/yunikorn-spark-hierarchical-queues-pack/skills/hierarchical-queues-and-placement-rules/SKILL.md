---
name: hierarchical-queues-and-placement-rules
description: Organize multi-tenant Spark and Flink workloads into YuniKorn hierarchical queues with tag placement rules.
---
# YuniKorn Hierarchical Queues & Automated Placement Rules

## Operational Guidance
- Define hierarchical YuniKorn queues in queues.yaml with explicit guaranteed and max resource limits per org/team, using placementrules (tag -> fixed fallback) so every submitted Spark or Kubernetes workload maps cleanly to its cost center.
- Use FIFO or StateAware sorting on production ETL queues and Fair sorting on shared interactive notebook queues so short analytical queries are never blocked behind multi-hour backfills.
