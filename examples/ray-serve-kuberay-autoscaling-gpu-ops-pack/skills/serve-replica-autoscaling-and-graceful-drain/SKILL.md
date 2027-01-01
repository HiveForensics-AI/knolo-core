---
name: serve-replica-autoscaling-and-graceful-drain
description: Scale inference replicas smoothly without dropping in-flight HTTP requests.
---
# Ray Serve Replica Autoscaling & Zero-Drop Rolling Upgrades

## Operational Guidance
- Configure target_ongoing_requests and upscale/downscale_delay_s on Ray Serve deployments with max_ongoing_requests caps to apply clean backpressure.
- Use RayService HA blue-green cluster cutovers in KubeRay when upgrading Python or CUDA dependencies.
