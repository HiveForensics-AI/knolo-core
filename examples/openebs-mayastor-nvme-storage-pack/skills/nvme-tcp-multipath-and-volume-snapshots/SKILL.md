---
name: nvme-tcp-multipath-and-volume-snapshots
description: Enable NVMe-oF TCP multipath failover, thin provisioning alerts, and CSI snapshot schedules in OpenEBS.
---
# NVMe-oF TCP Failover & Thin-Provisioning Capacity Alerts

## Operational Guidance
- Ensure host kernels run with nvme_core.multipath=Y and configure explicit ioTimeout values on Mayastor StorageClasses so transient nexus failovers pause I/O cleanly instead of flipping filesystems read-only.
- Alert early when DiskPool used capacity crosses 75% under thin provisioning so copy-on-write CSI snapshots and database WAL spikes never stall pool writes.
