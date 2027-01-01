---
name: incremental-dirty-bitmap-backups
description: Take crash-consistent/quiesced VM backups without freezing production guests.
---
# QEMU Dirty-Bitmap Incremental Backups & Guest Agent

## Operational Guidance
- Install qemu-guest-agent inside guests so virsh backup-begin / virsh snapshot-create-as --quiesce flushes filesystems cleanly before snapshotting.
- Avoid deep chains of external qcow2 snapshots; commit/pivot snapshots promptly after backup transfer and verify block-commit completion.
