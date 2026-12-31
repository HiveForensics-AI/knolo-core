---
name: rocksdb-backups-and-ulimit-tuning
description: Tune RocksDB file descriptor limits and take online/quiescent RocksDB backups on Tuwunel/Conduwuit homeservers.
---
# RocksDB File-Descriptor Sizing & Consistent Backups

## Operational Guidance
- Raise LimitNOFILE (e.g., 65536+) and configure explicit database_backup_path / RocksDB checkpoint commands (or clean service pause + ZFS/LVM snapshot) so you never copy live mutable RocksDB SST/WAL files mid-write.
- Keep database storage on local NVMe/SSD rather than NFS/SMB, because RocksDB relies on POSIX file locking and low-latency random reads for Matrix room DAG traversal.
