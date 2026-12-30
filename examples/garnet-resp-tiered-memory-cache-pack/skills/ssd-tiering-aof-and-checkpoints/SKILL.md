---
name: ssd-tiering-aof-and-checkpoints
description: Configure Garnet local NVMe tiering, hybrid-log read cache, and non-blocking checkpoints for durable recovery.
---
# NVMe Tiered Storage, Read Cache & Non-Blocking Checkpoints

## Operational Guidance
- Enable --storage-tier on fast local NVMe with --readcache sized for the hot working set so datasets larger than RAM serve hot reads at memory speed while cold keys page cleanly from SSD.
- Combine --enable-aof with periodic --checkpointdir snapshots (and --aof-commit-freq tuned to your RPO) so restart recovery replays only the bounded tail AOF instead of scanning unbounded logs.
