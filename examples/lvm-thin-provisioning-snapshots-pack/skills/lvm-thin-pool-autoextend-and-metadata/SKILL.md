---
name: lvm-thin-pool-autoextend-and-metadata
description: Prevent catastrophic LVM thin-pool metadata exhaustion by enabling dmeventd autoextend, monitoring Meta% separately from Data%, and keeping VG free space.
---
# LVM Thin Pool Metadata & Autoextend Safeguards

## Capacity Invariants
- Configure `thin_pool_autoextend_threshold = 70` and `thin_pool_autoextend_percent = 20` in `/etc/lvm/lvm.conf` with `lvm2-monitor.service` (`dmeventd`) active so `lvm` extends both data and metadata LVs before hitting 100%.
- Monitor **both** `Data%` and `Meta%` via `lvs -o +data_percent,metadata_percent`—a thin pool that hits 100% metadata switches all thin volumes to read-only or I/O error even when data space is half empty.
- Always keep unallocated free extents in the Volume Group (`vgs` `VFree > 15%`) so auto-extension and emergency `lvextend --poolmetadatasize` actually have room to grow.
