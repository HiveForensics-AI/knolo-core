---
name: sparkapplication-dynamic-allocation-and-shuffle
description: Configure SparkApplication dynamic allocation with shuffle tracking and local NVMe/ephemeral PVC shuffle mounts.
---
# Kubernetes Dynamic Allocation & Shuffle-Tracking Guardrails

## Operational Guidance
- Enable spark.dynamicAllocation.enabled=true together with spark.dynamicAllocation.shuffleTracking.enabled=true and explicit minExecutors/maxExecutors in SparkApplication specs managed by spark-operator so clusters scale down idle executors between stages.
- Mount fast local NVMe emptyDir or dynamic ephemeral PVCs to spark.local.dir rather than writing shuffle spill files into root container overlayfs, preventing kubelet disk-pressure evictions.
