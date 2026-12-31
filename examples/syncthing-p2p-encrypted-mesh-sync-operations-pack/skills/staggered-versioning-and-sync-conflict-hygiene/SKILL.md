---
name: staggered-versioning-and-sync-conflict-hygiene
description: Enable Staggered File Versioning and alert on *.sync-conflict-* files rather than relying on sync as a backup.
---
# Staggered Versioning, Conflict Alerts & Backup Separation

## Operational Guidance
- Treat Syncthing as replication rather than a backup: pair it with Staggered File Versioning on the primary hub plus separate immutable snapshot backups (restic/ZFS) to survive ransomware or mass deletion.
- Exclude transient lockfiles, SQLite WAL files, and node_modules via .stignore, and monitor for *.sync-conflict-* files so concurrent edits are resolved before diverging.
