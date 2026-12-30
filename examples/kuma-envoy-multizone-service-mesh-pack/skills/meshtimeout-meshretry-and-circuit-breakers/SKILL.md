---
name: meshtimeout-meshretry-and-circuit-breakers
description: Standardize Kuma MeshTimeout, MeshRetry, and MeshCircuitBreaker policies at mesh and service scopes.
---
# Standardized MeshTimeout, MeshRetry & Circuit-Breaker Policies

## Operational Guidance
- Define safe Mesh-wide default MeshTimeout and MeshCircuitBreaker policies (maxConnections, maxPendingRequests, outlier detection) and override them per targetRef only for documented long-running streaming routes.
- Restrict MeshRetry strictly to idempotent HTTP methods (GET, HEAD, OPTIONS) with bounded retry budgets so transient upstream 503s do not duplicate non-idempotent POST writes.
