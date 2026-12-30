---
name: driver-executor-memory-overhead-and-spot
description: Size Spark memoryOverhead accurately for PySpark/Arrow jobs and isolate drivers onto On-Demand nodes.
---
# PySpark MemoryOverhead Sizing & Spot-Safe Node Placement

## Operational Guidance
- Schedule Spark driver pods strictly onto On-Demand nodes via nodeSelector/affinity while running fault-tolerant executor pods on Spot/Preemptible pools with spark.decommission.enabled=true and shuffle migration enabled.
- Allocate generous memoryOverhead (20-35% of executor memory, or explicit spark.executor.pyspark.memory) for PySpark, Pandas UDF, and Arrow workloads so Kubernetes cgroup OOM-killer does not terminate executors silently.
