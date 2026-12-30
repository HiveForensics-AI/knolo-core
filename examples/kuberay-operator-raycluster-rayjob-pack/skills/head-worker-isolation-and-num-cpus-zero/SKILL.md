---
name: head-worker-isolation-and-num-cpus-zero
description: Set num-cpus=0 on KubeRay head nodes so user tasks never starve Ray GCS, dashboard, or autoscaler.
---
# KubeRay Head-Node Isolation & Zero-Workload Guardrails

## Operational Guidance
- Always configure rayStartParams num-cpus: "0" on KubeRay RayCluster headGroupSpec so compute tasks and actors schedule strictly onto workerGroupSpecs and never OOM-kill the Ray head GCS process.
- Mount /dev/shm backed by explicit memory emptyDir sized to 25-30% of worker pod RAM (matching Ray object store memory) so Plasma shared-memory spills do not crash containers on Kubernetes default 64Mi /dev/shm.
