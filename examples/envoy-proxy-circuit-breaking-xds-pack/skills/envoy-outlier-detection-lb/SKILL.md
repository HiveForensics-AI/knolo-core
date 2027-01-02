---
name: envoy-outlier-detection-lb
description: Active/passive health checks, OutlierDetection ejection caps, and avoiding panic-mode cascading failures in Envoy.
---

# Envoy OutlierDetection, Panic Thresholds & Load Balancing

## Passive Health & Ejection Bounds
- Enable OutlierDetection (consecutive_5xx, consecutive_gateway_failure, interval, base_ejection_time) so Envoy ejects degraded upstream pods in seconds even when liveness probes still pass.
- Cap max_ejection_percent (30%-50%) and understand common_lb_config.healthy_panic_threshold: if healthy hosts drop below 50%, Envoy enters panic mode and routes traffic to all hosts including unhealthy ones.
- Combine LEAST_REQUEST load balancing with slow_start_config so newly warmed backends do not immediately get flooded.
