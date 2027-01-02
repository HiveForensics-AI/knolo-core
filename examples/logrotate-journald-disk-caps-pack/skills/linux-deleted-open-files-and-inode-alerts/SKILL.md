---
name: linux-deleted-open-files-and-inode-alerts
description: Isolate log floods from root filesystems and diagnose phantom df-vs-du disk usage caused by unlinked open log file descriptors.
---
# Disk Isolation & Unlinked File-Descriptor Diagnostics

## Operational Safeguards
- Mount `/var/log` on a separate filesystem/LV from `/` and database data volumes so a runaway debug log can never stall SSH, systemd, or PostgreSQL WAL writes.
- When `df -h` shows 100% full while `du -sh` shows free space, run `lsof +L1` to find daemons holding unlinked `(deleted)` log descriptors because `postrotate` failed to signal a reopen.
- Alert on both disk space (`>80%`) and inode exhaustion (`df -i >80%`).
