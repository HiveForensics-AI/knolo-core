---
name: gitlab-ci-resource-groups-and-rollouts
description: Prevent overlapping GitLab CI deployments from racing on Terraform state or Kubernetes clusters using resource_group and oldest_first ordering.
---
# Deployment Concurrency & Environment Safety

## Release Controls
- Attach `resource_group: prod-deploy` (with `process_mode: oldest_first` via API) to every Terraform apply and production deploy job so two merged MRs never deploy concurrently out of order.
- Declare explicit `environment: { name: production, url: ... }` blocks paired with `when: manual` approval gates or progressive canary verification jobs.
- Enforce `rules:changes` carefully with fallback full-run schedules so skipped path filters never mask broken integration tests.
