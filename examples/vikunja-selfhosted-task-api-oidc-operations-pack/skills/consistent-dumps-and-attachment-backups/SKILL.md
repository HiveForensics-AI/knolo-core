---
name: consistent-dumps-and-attachment-backups
description: Combine PostgreSQL dumps with files/ directory backups (or S3) and test Vikunja upgrades in staging.
---
# Consistent Vikunja Backups & Attachment Durability

## Operational Guidance
- Back up the PostgreSQL database via pg_dump alongside the files/ attachment volume (or configure S3 object storage) so task attachments and Kanban metadata stay synchronized.
- Pin exact Vikunja container tags and review migration release notes before upgrading, running vikunja dump as an additional portable JSON/ZIP snapshot.
