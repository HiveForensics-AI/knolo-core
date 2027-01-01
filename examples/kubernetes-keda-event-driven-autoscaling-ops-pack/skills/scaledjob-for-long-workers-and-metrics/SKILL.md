---
name: scaledjob-for-long-workers-and-metrics
description: Prevent SIGTERM mid-job kills on multi-minute AI/video workers.
---
# ScaledJob for Long-Running Tasks & KEDA Operator Metrics

## Operational Guidance
- Use KEDA ScaledJob instead of ScaledObject for long-running non-interruptible batch jobs (video rendering, ML inference) so scale-down never kills in-flight work.
- Scrape KEDA operator Prometheus metrics to alert on keda_scaler_errors_total and stalled ScaledObject active status.
