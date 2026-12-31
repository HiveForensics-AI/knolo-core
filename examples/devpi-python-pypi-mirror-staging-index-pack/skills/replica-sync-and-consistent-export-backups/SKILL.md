---
name: replica-sync-and-consistent-export-backups
description: Run read replicas for heavy CI pip/uv installs and take consistent devpi-export/filesystem snapshots.
---
# devpi Primary/Replica Scaling & Consistent Backup Snapshots

## Operational Guidance
- Front devpi-server with NGINX serving cached +files/ artifacts directly and attach devpi-server --role=replica instances in secondary CI regions so PyPI outages never halt builds.
- Use devpi-server with PostgreSQL storage (devpi-postgresql) or quiescent ZFS/LVM snapshots + periodic devpi-export archives rather than copying a live SQLite directory.
