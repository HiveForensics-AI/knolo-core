---
name: nvme-shuffle-storage-and-arrow-flight-tls
description: Mount fast local NVMe volumes for Ballista shuffle work_dir and secure inter-node Arrow Flight RPC.
---
# NVMe Shuffle Work Directories & Arrow Flight Security

## Operational Guidance
- Point executor --work-dir at dedicated local NVMe/ephemeral SSDs with automatic cleanup enabled so intermediate Arrow IPC shuffle files do not saturate network-attached storage or fill root disks.
- Isolate Ballista scheduler/executor gRPC and Arrow Flight ports inside a private cluster mesh/NetworkPolicy so arbitrary external clients cannot submit unbounded distributed queries.
