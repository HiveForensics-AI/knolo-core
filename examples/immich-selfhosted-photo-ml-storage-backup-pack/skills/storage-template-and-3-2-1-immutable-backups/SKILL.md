---
name: storage-template-and-3-2-1-immutable-backups
description: Separate original media folders from regenerable thumbs/encoded-video caches for lean 3-2-1 backups.
---
# Selective 3-2-1 Media Backups & Storage Template Hygiene

## Operational Guidance
- Back up library/, upload/, profile/, and backups/ (SQL dumps) with restic/borg/rclone to offsite storage while excluding regenerable thumbs/ and encoded-video/ directories to save storage and bandwidth.
- Keep UPLOAD_LOCATION on reliable local RAID/ZFS storage rather than flaky high-latency SMB mounts, and mount external libraries read-only (:ro) to protect existing photo archives.
