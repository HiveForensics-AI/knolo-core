---
name: safe-disk-replacement-and-rebuild-throttling
description: Replace degraded drives safely without accidentally zeroing a healthy member.
---
# Deterministic Failed-Disk Replacement & Rebuild Speed

## Operational Guidance
- Identify the failing member by serial number (/dev/disk/by-id/), mark it --fail and --remove, copy the partition table to the replacement, and add it with mdadm --add.
- Tune /proc/sys/dev/raid/speed_limit_min and speed_limit_max during rebuilds so recovery finishes quickly without starving production I/O.
