---
name: cpu-memory-limits-and-graceful-reloads
description: Run self-hosted workerd behind Envoy/NGINX with cgroup memory caps, watchdogs, and structured metrics.
---
# Isolate Resource Watchdogs & Production Reverse-Proxy Fronting

## Operational Guidance
- Front self-hosted workerd sockets with Envoy or NGINX for TLS termination, request-body caps, and per-client rate limiting while running multiple workerd replicas behind Kubernetes health probes.
- Monitor isolate restart rates, unhandled rejection logs, and container RSS continuously so leaky in-memory caches inside long-lived global scopes are caught before hitting cgroup OOM limits.
