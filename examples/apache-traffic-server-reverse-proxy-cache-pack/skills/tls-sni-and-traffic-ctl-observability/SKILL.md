---
name: tls-sni-and-traffic-ctl-observability
description: Manage multi-domain TLS policies and inspect live cache hit ratios without restarts.
---
# sni.yaml TLS Controls & traffic_ctl Live Diagnostics

## Operational Guidance
- Configure sni.yaml for per-SNI TLS 1.3 cipher policies, OCSP stapling, and origin verification (verify_server_policy: ENFORCE).
- Reload config changes via traffic_ctl config reload and scrape traffic_ctl metric match proxy.process.cache for hit ratio, origin 5xx, and RAM cache churn.
