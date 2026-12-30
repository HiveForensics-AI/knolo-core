---
name: profiles-and-production-manifest-reuse
description: Derive DevSpace dev overrides from production Helm/Kustomize charts using declarative profiles.
---
# Single-Source Manifest Reuse via DevSpace Profiles

## Operational Guidance
- Keep production Helm charts or Kustomize overlays untouched and apply dev-only patches (debug image, single replica, relaxed liveness probes, open debugger port) inside DevSpace profiles.
- Use devspace vars with non-interactive defaults for CI preview environments so pull-request preview deployments spin up cleanly per branch namespace.
