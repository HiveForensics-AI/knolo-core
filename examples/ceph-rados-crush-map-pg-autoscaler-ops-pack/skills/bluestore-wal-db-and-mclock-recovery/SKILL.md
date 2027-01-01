---
name: bluestore-wal-db-and-mclock-recovery
description: Keep foreground RBD/CephFS IOPS stable while rebuilding failed OSDs.
---
# BlueStore NVMe RocksDB/WAL Sizing & mClock Recovery QoS

## Operational Guidance
- Allocate dedicated NVMe BlueStore DB/WAL partitions (at least 4% of HDD capacity) and use the mClock balanced or high_client_ops profile so OSD backfills do not starve production VMs.
- Always set ceph osd set noout during brief planned host reboots and unset it immediately after recovery.
