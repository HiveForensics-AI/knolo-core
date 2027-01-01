---
name: incremental-backups-and-etl-hygiene
description: Protect against accidental document deletes and test encrypted restores routinely.
---
# Periodic Incremental Backups, Revisions & External Replication

## Operational Guidance
- Enable Document Revisions on critical collections and schedule Periodic Backups (full + incremental) encrypted to off-site S3/Azure storage.
- Test restore operations into an isolated RavenDB instance periodically and monitor External Replication / ETL task lag.
