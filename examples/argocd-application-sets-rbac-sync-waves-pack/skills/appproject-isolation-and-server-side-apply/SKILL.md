---
name: appproject-isolation-and-server-side-apply
description: Prevent rogue Applications from deploying into unauthorized clusters or namespaces.
---
# AppProject Least-Privilege Boundaries & Server-Side Apply

## Operational Guidance
- Restrict every team Argo CD AppProject to explicit sourceRepos, destinations, and clusterResourceWhitelist instead of using the default unrestricted project.
- Enable SyncOptions ServerSideApply=true on large CRD charts (Prometheus Operator, Istio) to avoid 262 KB last-applied-configuration annotation overflow errors.
