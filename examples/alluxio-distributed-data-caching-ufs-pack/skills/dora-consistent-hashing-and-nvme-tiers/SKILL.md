---
name: dora-consistent-hashing-and-nvme-tiers
description: Configure Alluxio worker NVMe page stores and consistent-hashing membership for scalable AI data caching.
---
# Worker Consistent Hashing & Local NVMe Page-Cache Sizing

## Operational Guidance
- Mount local RAID-0 or dedicated NVMe SSDs to Alluxio worker page stores with alluxio.worker.page.store.page.size tuned to workload I/O (1-4 MB for Parquet/training shards) to maximize sequential read bandwidth.
- Use stable StatefulSet pod identities and etcd-backed worker membership so consistent-hashing ring churn stays minimal during rolling upgrades and hot shards remain cached.
