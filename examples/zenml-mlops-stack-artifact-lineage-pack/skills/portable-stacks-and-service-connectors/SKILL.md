---
name: portable-stacks-and-service-connectors
description: Configure ZenML Service Connectors and named stacks so identical pipelines promote from dev to prod cleanly.
---
# Portable MLOps Stacks & Short-Lived Service Connectors

## Operational Guidance
- Bind cloud artifact stores, container registries, and orchestrators in ZenML via Service Connectors using IAM workload identity or short-lived OIDC tokens rather than static access keys embedded in stack components.
- Promote pipelines by switching active ZenML stacks (dev-local -> staging-k8s -> prod-k8s) via CI flags without branching pipeline Python code across environments.
