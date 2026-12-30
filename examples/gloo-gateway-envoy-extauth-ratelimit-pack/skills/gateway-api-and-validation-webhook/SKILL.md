---
name: gateway-api-and-validation-webhook
description: Manage Gloo Gateway with Kubernetes Gateway API HTTPRoutes and strict alwaysAccept=false admission validation.
---
# Gateway API Routes & Strict xDS Validation Webhooks

## Operational Guidance
- Adopt Kubernetes Gateway API (Gateway, HTTPRoute, ReferenceGrant) on Gloo Gateway paired with typed RouteOption/VirtualHostOption policies so routing stays portable across upgrades.
- Configure Gloo validation webhook with alwaysAccept=false and warnRouteShortCircuiting=true so malformed Envoy filter configs or conflicting prefixes fail at GitOps apply time instead of freezing the entire xDS snapshot.
