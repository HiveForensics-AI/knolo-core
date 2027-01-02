---
name: envoy-ext-authz-grpc-and-fail-closed
description: Keep Envoy ext_authz sub-5ms and secure by using HTTP/2 gRPC transport, enforcing failure_mode_allow: false on auth routes, and setting tight timeouts.
---
# Envoy ext_authz gRPC & Fail-Closed Standards

## Filter Architecture
- Prefer **gRPC** (`grpc_service.envoy_grpc`) over HTTP/1.1 for `ext-authz` services so Envoy multiplexes thousands of auth checks per second over persistent HTTP/2 connections with low serialization overhead.
- Keep `failure_mode_allow: false` (fail-closed, returning HTTP `403` or `status_on_error: 503`) on all authenticated APIs—only set `failure_mode_allow: true` on non-security enrichment filters where availability strictly beats authorization.
- Set tight timeouts (`timeout: 0.25s`–`0.5s`) paired with circuit breakers and an HA multi-replica authz backend (running local JWKS/policy caches in memory, never hitting slow remote DBs on every check).
