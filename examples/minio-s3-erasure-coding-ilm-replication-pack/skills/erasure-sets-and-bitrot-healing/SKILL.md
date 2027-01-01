---
name: erasure-sets-and-bitrot-healing
description: Survive multi-drive and node failures without losing object availability.
---
# Erasure Set Parity Sizing & Automated Bitrot Healing

## Operational Guidance
- Deploy MinIO distributed pools with symmetric drives across nodes and EC:4 parity (for 12-16 drive sets) so clusters retain read/write quorum even during simultaneous drive replacements.
- Verify HighwayHash bitrot protection and monitor minio_cluster_drive_offline_total Prometheus metrics before running mc admin heal on replaced disks.
