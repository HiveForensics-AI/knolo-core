---
name: graceful-reloads-and-prometheus-metrics
description: Deploy code updates with zero dropped requests and monitor worker saturation.
---
# Graceful Config Reloads & Caddy/PHP Observability

## Operational Guidance
- Use caddy reload --config /etc/caddy/Caddyfile or rolling container replacement with readiness probes so active worker requests drain cleanly.
- Enable Caddy admin metrics endpoint on localhost:2019/metrics to track frankenphp_busy_threads, request duration percentiles, and worker restart counts.
