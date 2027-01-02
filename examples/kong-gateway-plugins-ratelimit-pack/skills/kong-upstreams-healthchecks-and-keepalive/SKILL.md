---
name: kong-upstreams-healthchecks-and-keepalive
description: Eliminate upstream 502 spikes in Kong Gateway using passive circuit breaking, tuned upstream_keepalive_pool_size, and Prometheus observability.
---
# Upstream Resilience & Connection Pooling

## Proxy Performance
- Combine **passive** health checks (`unhealthy.http_failures`, `tcp_failures`) with lightweight **active** probes on Kong `Upstreams` so crashed backend pods eject in seconds without spamming health endpoints.
- Align `upstream_keepalive_idle_timeout` in Kong strictly **shorter** than backend server keep-alive timeouts (e.g. Kong `55s` vs backend `60s`) to prevent race-condition `502 Bad Gateway` errors on reused closed sockets.
- Enable the `prometheus` plugin with `per_consumer: false` (to control cardinality) and alert on `kong_http_requests_total` 5xx spikes and `kong_upstream_latency_ms` P99.
