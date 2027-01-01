---
name: webhook-ha-and-failure-policy-safety
description: Ensure policy engine upgrades never stall cluster scheduling.
---
# Admission Webhook High Availability & Failure Policy Tuning

## Operational Guidance
- Deploy Kyverno admission controller with at least 3 replicas, PodDisruptionBudget, and tight resourceFilters excluding internal system objects.
- Use failurePolicy: Fail only on critical security policies once HA webhook latency p99 stays under 100ms.
