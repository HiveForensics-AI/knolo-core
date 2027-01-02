---
name: lvm-online-resize-and-backup-metadata
description: Resize Linux filesystems safely with lvextend -r, preserve /etc/lvm/backup archives, and never shrink XFS or active LVs without fsck.
---
# Online Resize & Metadata Recovery Hygiene

## Safe Maintenance
- Use `lvextend -r -L +50G /dev/vg/lv` (`-r` invokes `fsadm` to grow ext4/XFS atomically alongside the LV) instead of separate error-prone resize commands.
- Never attempt to shrink an `XFS` volume (XFS does not support shrinking), and always unmount + `e2fsck -f` + `lvreduce -r` together when shrinking `ext4` to prevent truncating the filesystem.
- Verify `/etc/lvm/backup` and `/etc/lvm/archive` are backed up off-host so `vgcfgrestore` can recover accidentally wiped PV headers.
