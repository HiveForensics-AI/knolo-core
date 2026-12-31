---
name: automated-zulip-backup-and-s3-uploads
description: Schedule manage.py backup archives and offload Zulip user uploads/avatars to S3-compatible object storage.
---
# Zulip Scheduled Backups & S3 Media Storage Offload

## Operational Guidance
- Run /home/zulip/deployments/current/manage.py backup on a cron schedule and copy encrypted tarballs off-host, periodically verifying restores with scripts/setup/restore-backup in staging.
- Configure S3_BUCKET and S3_AVATAR_BUCKET in /etc/zulip/settings.py for medium-to-large workspaces so multi-gigabyte file uploads do not bloat local backup archives or app servers.
