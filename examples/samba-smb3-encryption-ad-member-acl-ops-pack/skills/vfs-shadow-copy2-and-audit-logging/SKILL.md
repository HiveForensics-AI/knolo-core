---
name: vfs-shadow-copy2-and-audit-logging
description: Expose ZFS/Btrfs/LVM snapshots as Windows Previous Versions and log share mutations.
---
# Shadow Copy Snapshots & Full-Audit Logging

## Operational Guidance
- Pair vfs_shadow_copy2 with read-only ZFS/Btrfs snapshots so end users can restore accidentally deleted files themselves without admin intervention.
- Use vfs_full_audit scoped to unlink, renameat, and pwrite events (avoiding noisy stat/open floods) forwarded to rsyslog/SIEM.
