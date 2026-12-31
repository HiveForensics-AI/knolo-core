---
name: ephemeral-pr-namespaces-and-ttl-cleanup
description: Provision isolated per-PR Kubernetes namespaces via Garden variables and tear them down automatically on PR close.
---
# Ephemeral PR Preview Namespaces & Automated Cleanup

## Operational Guidance
- Parameterize environment namespaces (pr-${var.prNumber}) and ingress hostnames in project.garden.yml with tight ResourceQuotas and LimitRanges so preview deployments cannot starve staging clusters.
- Attach GitHub Actions pull_request closed triggers running garden cleanup deploy --env preview (plus a nightly TTL sweeper for orphaned namespaces).
