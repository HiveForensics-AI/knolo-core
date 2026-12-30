---
name: work-pools-and-kubernetes-workers
description: Separate Prefect work pools by workload profile with typed Kubernetes job templates and resource bounds.
---
# Prefect Work-Pool Segmentation & Kubernetes Job Templates

## Operational Guidance
- Create dedicated Prefect work pools and work queues for lightweight API orchestration versus memory-heavy ETL/GPU jobs so bursty batch backfills never starve scheduled SLA flows.
- Define base job templates with explicit Kubernetes requests, limits, activeDeadlineSeconds, and imagePullPolicy rather than inheriting unbounded cluster defaults.
