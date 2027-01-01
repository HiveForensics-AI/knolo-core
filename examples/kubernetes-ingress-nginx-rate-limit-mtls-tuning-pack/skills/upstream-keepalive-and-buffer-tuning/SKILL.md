---
name: upstream-keepalive-and-buffer-tuning
description: Eliminate 502/504 spikes and ephemeral port exhaustion under high RPS.
---
# Upstream Keepalive Pools, Timeouts & Worker Sizing

## Operational Guidance
- Configure upstream-keepalive-connections, upstream-keepalive-requests, and keep-alive-requests in ConfigMap alongside proxy-buffer-size calibrated for large OIDC/JWT headers.
- Set worker-shutdown-timeout and Pod terminationGracePeriodSeconds >= 60s with a preStop sleep 10 hook so cloud load balancers drain before Nginx stops.
