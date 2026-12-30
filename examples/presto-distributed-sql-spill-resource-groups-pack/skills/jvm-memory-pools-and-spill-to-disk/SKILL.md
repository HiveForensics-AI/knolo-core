---
name: jvm-memory-pools-and-spill-to-disk
description: Balance Presto JVM heap, query.max-memory-per-node, and fast local NVMe spill paths for large joins.
---
# Worker Heap Calibration & Safe NVMe Spill-to-Disk

## Operational Guidance
- Allocate 70-80% of worker RAM to JVM -Xmx with G1GC and size query.max-memory-per-node plus memory.heap-headroom-per-node conservatively so concurrent hash aggregations do not trigger worker OOM crashes.
- Enable experimental.spill-enabled=true backed by dedicated local NVMe scratch paths (experimental.spiller-spill-path) on ETL clusters so occasional huge GROUP BY or ORDER BY queries spill gracefully instead of failing.
