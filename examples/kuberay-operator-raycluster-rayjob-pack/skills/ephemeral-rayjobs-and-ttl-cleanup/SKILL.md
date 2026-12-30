---
name: ephemeral-rayjobs-and-ttl-cleanup
description: Run batch training/ETL via KubeRay RayJob CRDs with shutdownAfterJobFinishes and ttlSecondsAfterFinished.
---
# Ephemeral RayJob Lifecycles & Zero-Idle GPU Cleanup

## Operational Guidance
- Prefer declarative KubeRay RayJob CRDs with shutdownAfterJobFinishes: true and explicit ttlSecondsAfterFinished for scheduled ML batch pipelines so GPU worker pools spin down immediately upon completion.
- Enable KubeRay in-tree autoscaling (enableInTreeAutoscaling: true, idleTimeoutSeconds) paired with Kueue or Karpenter so multi-stage Ray workflows scale GPU workers up on demand and release idle nodes cleanly.
