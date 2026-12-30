---
name: jwt-jwks-caching-and-hot-reloads
description: Validate OIDC JWTs via cached JWKS in Tyk and execute zero-drop configuration hot reloads.
---
# JWKS Token Verification & Zero-Drop Hot Reload Hygiene

## Operational Guidance
- Verify OIDC bearer tokens at the Tyk edge using upstream JWKS endpoints with strict issuer/audience/policy_field_name validation and disable insecure legacy auth fallbacks on public routes.
- Monitor Tyk gateway latency, Redis connection pool errors, and hot-reload status metrics while keeping admin API endpoints (x-tyk-authorization) strictly blocked from public ingress.
