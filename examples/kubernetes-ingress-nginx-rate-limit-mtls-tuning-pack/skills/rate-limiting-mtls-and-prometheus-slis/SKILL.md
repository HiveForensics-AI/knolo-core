---
name: rate-limiting-mtls-and-prometheus-slis
description: Protect origin APIs from bursts and track 5xx and reload durations.
---
# Edge Rate Limits, Client mTLS & Ingress Latency SLIs

## Operational Guidance
- Apply limit-rps / limit-connections annotations (with use-forwarded-headers and trusted proxy-real-ip-cidr) and client-certificate auth-tls-secret on partner webhooks.
- Alert on nginx_ingress_controller_config_last_reload_successful == 0 and p99 upstream_time regressions.
