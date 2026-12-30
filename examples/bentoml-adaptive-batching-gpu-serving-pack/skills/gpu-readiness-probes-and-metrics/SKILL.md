---
name: gpu-readiness-probes-and-metrics
description: Configure Kubernetes startup/readiness probes and Prometheus queue metrics for BentoML autoscaling.
---
# Model Warmup Probes & Queue-Depth Autoscaling

## Operational Guidance
- Use Kubernetes startupProbe with generous failureThreshold covering cold model deserialization plus a synthetic warmup inference pass before readinessProbe marks the BentoML pod eligible for traffic.
- Autoscale GPU replicas on BentoML Prometheus in-flight request count and adaptive-batch queue wait time rather than raw CPU utilization, which stays low even while GPU queues saturate.
