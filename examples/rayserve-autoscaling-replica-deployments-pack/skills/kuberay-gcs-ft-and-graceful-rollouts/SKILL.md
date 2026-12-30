---
name: kuberay-gcs-ft-and-graceful-rollouts
description: Enable external Redis GCS fault tolerance on KubeRay RayService clusters for zero-downtime upgrades.
---
# KubeRay GCS Fault Tolerance & Blue-Green Serve Rollouts

## Operational Guidance
- Back the Ray head Global Control Store (GCS) with external HA Redis (RAY_GCS_STORAGE) so a Ray head pod restart does not tear down active Ray Serve worker replicas.
- Use KubeRay RayService declarative serveConfigV2 updates with explicit graceful_shutdown_timeout_s so new deployment versions warm up and pass health checks before traffic shifts off old replicas.
