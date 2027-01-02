---
name: envoy-gateway-role-separation-and-grants
description: Enforce platform-vs-app boundaries in Kubernetes Gateway API with Envoy Gateway using allowedRoutes selectors and cross-namespace ReferenceGrants.
---
# Envoy Gateway Role Separation & Cross-Namespace Safety

## Gateway API Governance
- Separate platform-owned `Gateway` resources (TLS certs, listeners, ports, `allowedRoutes.namespaces.from: Selector`) from application-team `HTTPRoute` resources in `envoy-gateway` so app teams can manage paths and canary weights without modifying TLS or load-balancer configs.
- Never permit blanket cross-namespace backend references: require explicit `ReferenceGrant` objects in the target namespace permitting a specific source namespace's `HTTPRoute` to route to a named `Service`.
- Enforce strict `hostname` matching on listeners and routes to prevent accidental wildcard route hijacking between teams.
