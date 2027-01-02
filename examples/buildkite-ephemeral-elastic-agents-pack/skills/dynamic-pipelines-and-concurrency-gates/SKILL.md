---
name: dynamic-pipelines-and-concurrency-gates
description: Generate minimal affected-service Buildkite pipelines dynamically and serialize deployments with concurrency_group.
---
# Dynamic Pipeline Uploads, Concurrency Groups & Block-Step Approvals

## Fast & Safe Delivery
- Compute changed paths in a tiny initial step and run `buildkite-agent pipeline upload` dynamically so monorepo PRs only schedule impacted test matrices.
- Protect production deploy steps with `concurrency: 1`, `concurrency_group: '<service>/prod'`, and `concurrency_method: eager` so concurrent merges never interleave overlapping Terraform or Kubernetes rollouts.
