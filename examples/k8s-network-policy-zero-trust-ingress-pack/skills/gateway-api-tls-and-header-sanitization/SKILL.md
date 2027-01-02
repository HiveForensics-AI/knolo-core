---
name: gateway-api-tls-and-header-sanitization
description: Harden Gateway API HTTPRoutes with strict host matching, ReferenceGrants, and trusted proxy header stripping.
---
# Kubernetes Gateway API TLS Termination & Header Sanitization

## Edge Ingress Hygiene
- Use Gateway API `ReferenceGrant` to strictly scope cross-namespace Service and TLS Secret references instead of wildcard cluster-wide Ingress annotations.
- Strip untrusted client-supplied `X-Forwarded-For`, `X-Forwarded-Proto`, and internal auth headers at the edge Gateway before injecting verified proxy values.
