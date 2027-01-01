---
name: s3-object-storage-and-automated-backups
description: Keep local disk lean and protect community history with encrypted off-site backups.
---
# S3 Uploads/Backups & Off-Site Restore Verification

## Operational Guidance
- Configure DISCOURSE_S3_BUCKET, DISCOURSE_S3_BACKUP_BUCKET, and DISCOURSE_S3_CDN_URL via app.yml environment variables rather than mutable database settings.
- Verify automated daily Discourse backups include uploads when stored locally and test restores into a staging container before major PostgreSQL upgrades.
