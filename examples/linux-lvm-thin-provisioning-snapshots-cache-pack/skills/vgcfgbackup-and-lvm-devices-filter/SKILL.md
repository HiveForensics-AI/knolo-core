---
name: vgcfgbackup-and-lvm-devices-filter
description: Protect Volume Group layouts against accidental overwrites and multipath duplicate PV scans.
---
# Metadata Backups (vgcfgbackup) & Devices File Hygiene

## Operational Guidance
- Archive /etc/lvm/backup/ metadata snapshots off-host via vgcfgbackup after every PV/VG layout change.
- Use /etc/lvm/devices/system.devices (or strict global_filter rules) on SAN/multipath hosts so LVM2 binds only to multipath maps rather than raw /dev/sdX paths.
