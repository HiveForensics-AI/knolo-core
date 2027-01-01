---
name: gateway-api-httproute-and-referencegrant
description: Decouple platform Gateway infrastructure from application routing cleanly.
---
# Gateway API HTTPRoute, Weighted Canaries & ReferenceGrant

## Operational Guidance
- Manage TLS listeners and cloud LoadBalancers in platform-owned Gateway resources while letting app teams own namespaced HTTPRoutes with weighted canary backendRefs.
- Use explicit ReferenceGrant resources for cross-namespace Secret or Service references instead of weakening namespace RBAC.
