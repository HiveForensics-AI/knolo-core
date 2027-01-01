---
name: persistent-storage-and-vacuum-caps
description: Prevent /var/log/journal from filling root filesystems while retaining actionable incident history.
---
# Persistent Journal Storage & Bounded Disk Quotas

## Operational Guidance
- Set Storage=persistent, SystemMaxUse=2G, SystemKeepFree=4G, MaxFileSec=1day, and Compress=yes in /etc/systemd/journald.conf.d/99-ops.conf.
- Verify active limits with journalctl --disk-usage and reclaim space cleanly with journalctl --vacuum-size when investigating log storms.
