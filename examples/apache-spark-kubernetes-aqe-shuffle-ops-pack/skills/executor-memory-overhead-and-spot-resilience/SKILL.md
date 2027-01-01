---
name: executor-memory-overhead-and-spot-resilience
description: Prevent Kubernetes OOMKilled exits on PySpark and Arrow workloads.
---
# Executor memoryOverhead Sizing & Spot Instance Decommissioning

## Operational Guidance
- Allocate generous spark.executor.memoryOverhead (15%-30% for JVM, higher for PySpark/Pandas UDFs) so container cgroups do not kill off-heap buffers.
- Enable spark.decommission.enabled=true and storage.decommission.shuffleBlocks.enabled=true when running executors on preemptible/spot nodes.
