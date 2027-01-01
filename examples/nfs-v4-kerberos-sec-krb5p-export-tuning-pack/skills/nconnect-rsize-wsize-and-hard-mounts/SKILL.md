---
name: nconnect-rsize-wsize-and-hard-mounts
description: Avoid silent data corruption from soft mounts and saturate 10GbE+ NICs with nconnect.
---
# nconnect Multi-Stream Throughput & Hard Mount Safety

## Operational Guidance
- Always mount writeable production shares with hard,proto=tcp,vers=4.2,rsize=1048576,wsize=1048576 and nconnect=4 (or 8) on Linux 5.3+ clients.
- Keep sync enabled on /etc/exports unless backed by battery-protected NVRAM/ZFS SLOG so server power loss never acknowledges lost writes.
