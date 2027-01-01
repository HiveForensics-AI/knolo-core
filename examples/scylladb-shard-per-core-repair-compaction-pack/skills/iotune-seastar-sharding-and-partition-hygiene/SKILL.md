---
name: iotune-seastar-sharding-and-partition-hygiene
description: Prevent reactor stalls and tail latency spikes on NVMe arrays.
---
# Seastar Shard-per-Core I/O Calibration & Large Partition Guardrails

## Operational Guidance
- Run scylla_io_setup on dedicated NVMe volumes before production traffic so Seastar I/O queues accurately reflect disk IOPS and bandwidth ceilings.
- Monitor system.large_partitions and system.large_cells tables in ScyllaDB and bucket time-series partition keys so individual partitions stay well under 100 MB.
