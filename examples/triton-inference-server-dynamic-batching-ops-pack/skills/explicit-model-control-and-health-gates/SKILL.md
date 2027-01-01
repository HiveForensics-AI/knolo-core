---
name: explicit-model-control-and-health-gates
description: Prevent partial model reloads from serving degraded responses.
---
# Explicit Model Control & Readiness Probe Isolation

## Operational Guidance
- Run Triton with --model-control-mode=explicit in production instead of filesystem polling so model updates occur atomically through CI-controlled gRPC calls.
- Gate Kubernetes readiness on /v2/health/ready and alert on nv_inference_queue_duration_us regressions.
