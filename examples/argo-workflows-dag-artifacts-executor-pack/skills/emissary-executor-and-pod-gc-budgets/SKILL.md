---
name: emissary-executor-and-pod-gc-budgets
description: Run Argo Workflows on the Emissary executor with explicit podGC, activeDeadlineSeconds, and parallelism caps.
---
# Emissary Executor, Parallelism Caps & PodGC Hygiene

## Operational Guidance
- Standardize on the Emissary executor (no container runtime socket privileges required) and explicitly declare command/args in templates that use images lacking an OCI ENTRYPOINT.
- Set spec.parallelism, spec.activeDeadlineSeconds, and spec.podGC.strategy: OnWorkflowCompletion (or OnPodCompletion for large fan-outs) so wide withParam loops do not overwhelm the cluster API server.
