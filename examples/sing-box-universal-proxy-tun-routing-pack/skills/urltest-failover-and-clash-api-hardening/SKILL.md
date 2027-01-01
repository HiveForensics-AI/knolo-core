---
name: urltest-failover-and-clash-api-hardening
description: Tune urltest health probes and lock down the experimental clash_api controller.
---
# URLTest Outbound Failover & Clash API Hardening

## Operational Guidance
- Set realistic urltest intervals (3m-5m) and tolerance thresholds (50-100ms) to avoid flapping active TCP sessions across egress nodes.
- Bind experimental.clash_api.external_controller strictly to 127.0.0.1:9090 with a high-entropy secret bearer token and disable external_ui exposure on WAN.
