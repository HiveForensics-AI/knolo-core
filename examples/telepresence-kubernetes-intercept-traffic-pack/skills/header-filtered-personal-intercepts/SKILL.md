---
name: header-filtered-personal-intercepts
description: Prefer header-filtered Telepresence personal intercepts over global service intercepts in shared clusters.
---
# Header-Filtered Personal Intercepts & Shared-Cluster Safety

## Operational Guidance
- Avoid global Telepresence intercepts on shared staging services because they hijack traffic for every teammate; instead configure HTTP header-filtered personal intercepts (for example x-dev-session: bob) so only targeted requests route to localhost.
- Restrict Telepresence Traffic Manager RBAC to non-production development and staging namespaces so a misdirected kube-context can never intercept live production ingress traffic.
