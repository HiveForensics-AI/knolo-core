---
name: delta-backups-and-chain-length-caps
description: Configure WAL-G WALG_DELTA_MAX_STEPS and WALG_DELTA_ORIGIN to slash backup size without fragile chains.
---
# Page-Level Delta Backups & Bounded Delta Chain Lengths

## Operational Guidance
- Cap WALG_DELTA_MAX_STEPS at 6 (one weekly full base backup plus six daily delta backups) so WAL-G cuts S3 storage and backup duration dramatically while keeping restore dependency chains short and fast.
- Set WALG_COMPRESSION_METHOD=zstd (or lz4 for ultra-fast recovery) and tune WALG_UPLOAD_CONCURRENCY and WALG_UPLOAD_DISK_CONCURRENCY to match NVMe IOPS without starving live database queries.
