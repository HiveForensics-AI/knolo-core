---
name: pre-and-post-deployment-task-gates
description: Wire KeptnTaskDefinitions for pre-deployment readiness checks and post-deployment smoke/synthetic tests.
---
# Declarative Pre/Post-Deployment KeptnTask Gates

## Operational Guidance
- Annotate Kubernetes Deployments/StatefulSets with keptn.sh/workload, keptn.sh/version, and pre/post-deployment KeptnTaskDefinitions (Deno/container runners) so schema checks and synthetic probes gate every rollout automatically.
- Keep task containers pinned by digest with short timeouts and idempotent execution so retries during Argo CD or Flux reconciliation never trigger duplicate side effects.
