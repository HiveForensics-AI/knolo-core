---
name: pinned-releases-and-multi-store-backups
description: Pin Huly release tags and take coordinated backups of its database, MinIO object store, and workspace configs.
---
# Pinned Huly Releases & Coordinated Multi-Store Backups

## Operational Guidance
- Pin HULY_VERSION to explicit tagged releases in huly.conf/compose.yml and read migration notes carefully before upgrading, because workspace schema upgrades run automatically on transactor startup.
- Coordinate database backups (CockroachDB/PostgreSQL/MongoDB depending on deployment profile) with MinIO/S3 attachment buckets and .env secrets so disaster recovery restores workspaces and files together.
