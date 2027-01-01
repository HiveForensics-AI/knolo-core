---
name: strict-mtls-and-sidecar-scope-pruning
description: Lock down east-west traffic and slash Envoy xDS memory consumption.
---
# PeerAuthentication STRICT & Sidecar Egress Config Pruning

## Operational Guidance
- Roll out Istio PeerAuthentication PERMISSIVE first while verifying mTLS metrics, then switch production namespaces to STRICT paired with default-deny AuthorizationPolicies.
- Apply a mesh-wide default Sidecar resource restricting egress.hosts to ./* and istio-system/* (expanding explicitly per workload) so Envoy proxies do not receive every cluster service endpoint.
