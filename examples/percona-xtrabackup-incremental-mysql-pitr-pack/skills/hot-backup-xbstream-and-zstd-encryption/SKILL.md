---
name: hot-backup-xbstream-and-zstd-encryption
description: Stream compressed, encrypted InnoDB backups directly to object storage without filling local disk.
---
# Non-Blocking Hot Backups with xbstream, Zstd & Encryption

## Operational Guidance
- Run xtrabackup --backup --stream=xbstream --compress=zstd --encrypt=AES256 with a dedicated least-privilege backup MySQL user (BACKUP_ADMIN, RELOAD, PROCESS, REPLICATION CLIENT).
- Throttle I/O impact on busy primaries using --throttle or run backups off a dedicated delayed replica while recording xtrabackup_binlog_info.
