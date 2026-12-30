---
name: ephemeral-namespaces-and-clean-purge
description: Isolate developers in per-user Kubernetes namespaces and purge DevSpace preview stacks cleanly.
---
# Per-Developer Namespace Isolation & Automated Purge Teardown

## Operational Guidance
- Assign each developer or PR preview an isolated namespace (devspace use namespace dev-alice) backed by Kubernetes ResourceQuotas so experimental changes never collide.
- Run devspace purge (and CI branch-delete cleanup jobs) automatically so idle preview Deployments, PVCs, and LoadBalancers do not accumulate cloud spend.
