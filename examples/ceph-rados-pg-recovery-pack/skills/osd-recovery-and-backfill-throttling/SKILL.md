# Ceph OSD Recovery & OsdMaxBackfills Client Isolation

## Protecting Production IOPS During Disk Replacement
When an OSD fails or new hosts join, unrestricted recovery saturates NVMe/HDD queues and causes RBD/CephFS client IO stalls.
- Bound `osd_max_backfills` (`OsdMaxBackfills`, typically `1`–`2` on HDD pools or `2`–`4` on NVMe) and `osd_recovery_max_active` with `mclock_profile=high_client_ops` during business hours.
- Set `ceph osd set noout` before planned host reboots or kernel patching so temporary maintenance does not trigger cluster-wide rebalancing; unset `noout` promptly once OSDs return up+in.
- Keep separate CRUSH device classes (`nvme`, `ssd`, `hdd`) so fast metadata/WAL pools never place Placement Groups onto slow spinning disks.\n