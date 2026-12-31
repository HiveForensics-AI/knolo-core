---
name: pinned-releases-and-database-backup-before-upgrade
description: Pin explicit Immich image tags and read breaking-change release notes before upgrading server and Postgres vector extensions.
---
# Pinned Immich Release Upgrades & Pre-Flight DB Snapshots

## Operational Guidance
- Pin IMMICH_VERSION to explicit semver tags rather than :release or :latest, and review release notes before upgrading because database schema or VectorChord/pgvector migrations can require staged steps.
- Verify Immich's automated pg_dumpall SQL backups (UPLOAD_LOCATION/backups) are non-empty and synced off-host together with library/, upload/, and profile/ before every upgrade.
