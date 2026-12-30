---
name: proxy-graceful-drain-and-status-metrics
description: Configure Kong worker graceful shutdown, upstream health checks, and Prometheus plugin cardinality bounds.
---
# Upstream Active Health Checks & Bounded Prometheus Metrics

## Operational Guidance
- Enable KongUpstreamPolicy active/passive health checks and preStop termination drain delays so unhealthy backend pods eject within seconds and proxy rolling upgrades drop zero HTTP/2 connections.
- Configure the Kong Prometheus plugin with per_consumer=false on high-cardinality public APIs so thousands of API consumers do not explode Prometheus time-series counts.
