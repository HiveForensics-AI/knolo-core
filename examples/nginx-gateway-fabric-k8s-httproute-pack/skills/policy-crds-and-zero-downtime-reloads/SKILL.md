---
name: policy-crds-and-zero-downtime-reloads
description: Configure NGINX Gateway Fabric ClientSettingsPolicy, UpstreamSettingsPolicy, and Prometheus metrics.
---
# Declarative NGINX Policy CRDs & Reload Observability

## Operational Guidance
- Use typed NGINX Gateway Fabric policy CRDs (ClientSettingsPolicy, UpstreamSettingsPolicy, ObservabilityPolicy) for body size caps, keepalive pools, and OTel tracing instead of ad-hoc raw config snippets wherever possible.
- Monitor nginx_gateway_fabric_nginx_reloads_total and nginx_gateway_fabric_nginx_reload_errors_total alongside PodDisruptionBudgets so rapid HTTPRoute churn never drops live client connections.
