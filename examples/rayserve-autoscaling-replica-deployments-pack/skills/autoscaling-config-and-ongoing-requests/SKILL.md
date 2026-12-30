---
name: autoscaling-config-and-ongoing-requests
description: Tune Ray Serve target_ongoing_requests, max_ongoing_requests, and upscale/downscale delays for smooth scaling.
---
# Ray Serve Queue-Based Autoscaling & Backpressure Tuning

## Operational Guidance
- Configure autoscaling_config with measured target_ongoing_requests and a conservative max_ongoing_requests ceiling so Ray Serve proxies shed or queue excess requests instead of crashing replicas with CUDA OOM.
- Set longer downscale_delay_s (300-600s) than upscale_delay_s (15-30s) for GPU deployments so cold-start model weights stay warm across short inter-burst lulls.
