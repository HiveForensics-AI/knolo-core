---
name: dcs-leader-lease-and-watchdog
description: Prevent dual-primary split-brain during etcd network partitions.
---
# DCS Leader Lease Tuning & Linux Softdog Watchdog Fencing

## Operational Guidance
- Configure Patroni ttl=30, loop_wait=10, and retry_timeout=10 alongside Linux watchdog (/dev/watchdog) in strict mode so a fenced primary hard-resets before its leader lock expires.
- Enable use_pg_rewind: true with wal_log_hints=on so demoted primaries rejoin the new leader cleanly without full pg_basebackup rebuilds.
