---
name: harvester-fd-limits-and-registry-persistence
description: Configure Filebeat close_inactive, clean_removed, and persistent registry volumes to prevent open-file leaks.
---
# Harvester File-Descriptor Hygiene & Persistent Registry State

## Operational Guidance
- Mount /usr/share/filebeat/data on a persistent hostPath/PVC so container restarts resume from exact file inode offsets instead of re-shipping gigabytes of historical logs.
- Tune close_inactive (e.g., 5m), close_removed: true, clean_inactive (greater than ignore_older), and harvester_limit so rotated container logs release deleted file descriptors promptly and never fill /var/log.
