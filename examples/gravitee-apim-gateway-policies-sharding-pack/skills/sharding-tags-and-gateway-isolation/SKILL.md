---
name: sharding-tags-and-gateway-isolation
description: Segregate public, partner, and internal APIs across isolated Gravitee Gateway pools using sharding tags.
---
# Gravitee Sharding Tags & Multi-Zone Gateway Isolation

## Operational Guidance
- Assign explicit sharding tags (public-edge, internal-mesh) to Gravitee APIs and configure matching tags on dedicated Gateway deployments so internal administrative APIs are never loaded onto internet-facing gateways.
- Run the stateless Gravitee Gateway separately from the Management API and Console UI so control-plane outages or database maintenance do not disrupt live API proxy traffic.
