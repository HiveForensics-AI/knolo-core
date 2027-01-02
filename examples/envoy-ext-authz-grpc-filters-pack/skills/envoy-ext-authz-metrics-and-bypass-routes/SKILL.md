---
name: envoy-ext-authz-metrics-and-bypass-routes
description: Manage public vs protected routes cleanly in Envoy with typed_per_filter_config overrides, dynamic_metadata sharing, and ext_authz Prometheus alerts.
---
# Route Scoping & Observability

## Operations
- Disable `ext_authz` cleanly on public routes (`/healthz`, `/.well-known/*`, `/login`) via route-level `typed_per_filter_config: { disabled: true }` rather than maintaining fragile URL regex bypass lists inside the authz service.
- Return structured authorization context in `dynamic_metadata` (`envoy.filters.http.ext_authz`) so downstream Envoy filters (rate-limiting, RBAC, access logging) can key on verified `tenant_id` without polluting upstream HTTP headers.
- Monitor `http.<prefix>.ext_authz.error`, `denied`, `failure_mode_allowed`, and gRPC cluster P99 latency to detect authz bottlenecks before they impact global API latency.
