# Multi-Tenant AppProject Isolation & Immutable Git Pins

## Hardening GitOps Supply Chain
- Restrict every team's `AppProject` with explicit `sourceRepos`, `destinations` (cluster + namespace allowlist), and `clusterResourceWhitelist` so tenant manifests cannot deploy cluster-wide `ClusterRoleBinding` escalations.
- Pin Helm chart dependencies and container images by immutable SHA-256 digest (or signed Git tag/commit) rather than mutable `:latest` tags or floating branches in production Applications.\n