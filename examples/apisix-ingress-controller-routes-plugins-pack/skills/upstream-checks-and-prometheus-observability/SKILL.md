---
name: upstream-checks-and-prometheus-observability
description: Configure APISIX ApisixUpstream active/passive health checks, retries, and low-cardinality Prometheus metrics.
---
# Upstream Health Checks & Low-Cardinality Edge Observability

## Operational Guidance
- Define ApisixUpstream active/passive health checks and bounded connect/send/read timeouts so slow or crashing Kubernetes pods stop receiving ingress requests rapidly.
- Enable the APISIX prometheus and opentelemetry plugins with route-level grouping (avoiding raw URI path labels) and alert on apisix_http_status 5xx rates and upstream latency p99.
