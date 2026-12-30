---
name: gateway-httproute-and-referencegrant
description: Enforce explicit cross-namespace ReferenceGrants and listener allowedRoutes in NGINX Gateway Fabric.
---
# Role-Oriented Gateway API & Cross-Namespace ReferenceGrant Hygiene

## Operational Guidance
- Restrict Gateway listener allowedRoutes.namespaces to explicit labeled namespaces and require target teams to publish scoped ReferenceGrant resources before any HTTPRoute can reference a backend Service or TLS Secret in another namespace.
- Inspect Gateway and HTTPRoute status.conditions (Accepted, ResolvedRefs, Programmed) in GitOps health checks so silent misconfigurations fail rollouts immediately.
