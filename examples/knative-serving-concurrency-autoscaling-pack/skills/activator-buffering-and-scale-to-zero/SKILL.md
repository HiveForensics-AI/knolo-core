---
name: activator-buffering-and-scale-to-zero
description: Configure target-burst-capacity and readiness probes so Knative Activator absorbs zero-to-one cold starts cleanly.
---
# Activator Path Buffering & Zero-to-One Cold-Start Guardrails

## Operational Guidance
- Keep `autoscaling.knative.dev/target-burst-capacity: "-1"` for latency-sensitive endpoints whose burst ratio exceeds 3x so the Activator always stays in the request path and queues spikes instead of returning HTTP 503.
- Use lightweight HTTP readiness probes (`periodSeconds: 1`, `successThreshold: 1`) on Knative user containers and keep init-container model or schema loads out of the cold-start critical path to keep zero-to-one latency predictable.
