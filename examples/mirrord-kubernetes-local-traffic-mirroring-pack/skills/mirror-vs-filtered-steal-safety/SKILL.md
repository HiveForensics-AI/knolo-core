---
name: mirror-vs-filtered-steal-safety
description: Default to mirrord incoming mirror mode or strict HTTP header filters when stealing staging traffic.
---
# Safe Traffic Mirroring vs Filtered Header Stealing

## Operational Guidance
- Default to incoming.mode=mirror in shared staging clusters so local debugging observes real service traffic without intercepting other teammates' requests, and use incoming.mode=steal strictly with narrow http_filter header/path rules (for example x-dev-user: alice).
- Keep mirrord strictly forbidden on production clusters via Kubernetes RBAC and MirrordPolicy CRDs so an accidental local kube-context switch can never siphon live customer requests or mutate production databases.
