---
name: promise-api-contracts-and-idempotent-pipelines
description: Design clean Kratix Promise CRD schemas with idempotent configure/delete container workflow pipelines.
---
# Clean Kratix Promise APIs & Idempotent Workflow Pipelines

## Operational Guidance
- Expose minimal, domain-focused fields in Kratix Promise CRD schemas (for example Postgres size, version, backupTier) while hiding underlying Helm charts, NetworkPolicies, and IAM policies inside platform-owned workflow containers.
- Keep every Kratix resource configure and delete pipeline container strictly idempotent, writing declarative manifests to /kratix/output and structured status updates to /kratix/metadata/status.yaml.
