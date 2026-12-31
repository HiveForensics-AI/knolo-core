---
name: decision-api-integration-with-ingress
description: Run Oathkeeper /decisions behind Envoy ext_authz or NGINX auth_request with bounded connection pools.
---
# Decision API Mode Behind Envoy/NGINX & Upstream Resilience

## Operational Guidance
- Deploy Oathkeeper in /decisions mode with Envoy ext_authz or NGINX auth_request when streaming large request bodies so Oathkeeper only inspects headers and never buffers gigabyte uploads.
- Configure fail-closed error handlers returning 401/403 JSON responses and monitor oathkeeper_requests_total alongside Kratos/Hydra upstream latency histograms.
