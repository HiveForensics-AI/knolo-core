---
name: aqe-skew-join-and-shuffle-partitions
description: Eliminate straggler tasks and small-file explosions automatically.
---
# Adaptive Query Execution & Skewed Shuffle Mitigation

## Operational Guidance
- Enable spark.sql.adaptive.enabled=true, coalescePartitions.enabled=true, and skewJoin.enabled=true so Spark splits skewed join partitions dynamically at runtime.
- Mount fast NVMe emptyDir or hostPath volumes to spark.local.dir for shuffle spill rather than slow network-attached root volumes.
