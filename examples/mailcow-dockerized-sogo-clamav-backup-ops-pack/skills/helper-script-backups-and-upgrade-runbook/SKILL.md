---
name: helper-script-backups-and-upgrade-runbook
description: Run nightly consistent backups of vmail, crypt, MariaDB, and Redis before executing update.sh.
---
# Automated backup_and_restore.sh & Zero-Surprise Upgrades

## Operational Guidance
- Schedule helper-scripts/backup_and_restore.sh backup all with MAILCOW_BACKUP_LOCATION synced to off-box encrypted S3/restic storage and test restores quarterly.
- Run ./update.sh --check first, snapshot the host or verify the latest backup timestamp, and confirm all containers return healthy via docker compose ps.
