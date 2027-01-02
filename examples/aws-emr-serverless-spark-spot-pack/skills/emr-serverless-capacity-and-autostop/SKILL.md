---
name: emr-serverless-capacity-and-autostop
description: Eliminate idle Spark cluster waste on AWS EMR Serverless by tuning autoStopConfiguration, hard MaximumCapacity budgets, and targeted pre-initialized pools.
---
# AWS EMR Serverless Capacity & Cost Bounds

## Resource Governance
- Configure `autoStopConfiguration: { enabled: true, idleTimeoutMinutes: 15 }` (or `5` for batch-only apps) and explicit `maximumCapacity` (`cpu`, `memory`, `disk`) on every `emr-serverless` application so runaway Spark jobs cannot scale unboundedly.
- Reserve `initialCapacity` (pre-initialized worker pools for <5s job start) strictly for latency-sensitive interactive or SLA-bound schedules—leave `initialCapacity` empty for daily/hourly batch ETL so you pay $0 between runs.
- Pin explicit EMR release labels (`emr-7.x`) and use Graviton (`ARM64`) architecture for ~20% better price-performance on pure JVM/Python Spark workloads.
