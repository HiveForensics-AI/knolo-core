---
name: security-policy-jwt-oidc-and-metrics
description: Offload JWT validation, CORS, and extAuth to Envoy Gateway cleanly.
---
# SecurityPolicy JWT/OIDC Auth & Envoy Proxy Observability

## Operational Guidance
- Validate OIDC/JWKS tokens at the gateway via SecurityPolicy jwt providers with explicit audiences and claim-to-header forwarding.
- Configure EnvoyProxy telemetry to export Prometheus metrics and OpenTelemetry access logs/traces to your cluster observability stack.
