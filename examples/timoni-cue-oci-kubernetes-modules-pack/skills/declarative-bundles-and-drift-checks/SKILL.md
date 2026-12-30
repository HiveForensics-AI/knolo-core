---
name: declarative-bundles-and-drift-checks
description: Orchestrate multi-module cluster stacks via Timoni Bundles with --wait health checks and drift diffs.
---
# Multi-Module Timoni Bundles & Server-Side Apply Diffs

## Operational Guidance
- Compose related infrastructure modules (cert-manager, ingress, app) into declarative bundle.cue files pinned by exact OCI digest and runtime values, applying them via Server-Side Apply.
- Run timoni apply --dry-run --diff in pull-request CI pipelines to surface exact Kubernetes field changes before merging infrastructure updates.
