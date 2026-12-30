---
name: gcs-fault-tolerance-and-observability
description: Enable external Redis GCS FT on long-lived KubeRay clusters and wire Prometheus/Grafana Ray metrics.
---
# External Redis GCS Fault Tolerance & Ray Metrics Wiring

## Operational Guidance
- Attach external HA Redis (ray.io/ft-enabled: "true") to long-lived KubeRay RayCluster and RayService deployments so head pod evictions or Kubernetes node upgrades preserve running worker state.
- Expose Ray head Prometheus metrics (port 8080) and alert on object-store spilling bytes, pending task queue depth, and unexpected worker pod restarts across GPU worker groups.
