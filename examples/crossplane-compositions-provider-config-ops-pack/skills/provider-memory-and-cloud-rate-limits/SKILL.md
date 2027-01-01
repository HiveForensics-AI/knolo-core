---
name: provider-memory-and-cloud-rate-limits
description: Stop cloud provider API throttling as managed resource counts grow.
---
# Crossplane Provider Polling Intervals & Rate-Limit Control

## Operational Guidance
- Tune --poll-interval and --max-reconcile-rate on Crossplane Provider ControllerConfigs and split cloud accounts across distinct ProviderConfigs with least-privilege IRSA/Workload Identity roles.
- Monitor workqueue_depth and reconciliation error metrics to detect drifted IAM permissions early.
