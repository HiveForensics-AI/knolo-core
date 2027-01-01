---
name: image-pinning-and-offhost-volume-backups
description: Prevent surprise watchtower breakage and ensure stateful container volumes back up cleanly.
---
# Pinned Image Tags & Consistent Stack Backups

## Operational Guidance
- Pin minor container image tags (e.g., postgres:16.6-alpine) instead of floating :latest in Dockge compose.yaml files.
- Schedule pre-backup database dumps (pg_dump/mysqldump) alongside encrypted restic/Borg snapshots of /opt/stacks and persistent Docker volumes.
