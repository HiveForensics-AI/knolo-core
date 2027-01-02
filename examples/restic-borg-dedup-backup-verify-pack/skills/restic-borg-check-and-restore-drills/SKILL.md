---
name: restic-borg-check-and-restore-drills
description: Prove backups are actually restorable by scheduling restic check --read-data-subset and automated weekly restore smoke tests.
---
# Integrity Verification & Restore Drills

## Verification Standards
- Run metadata checks weekly (`restic check` / `borg check --repository-only`) and rotating data-integrity checks (`restic check --read-data-subset=1/7` daily so 100% of pack data is verified every week without blowing S3 egress bills).
- Treat an untested backup as non-existent: automate a weekly restore job into an isolated ephemeral directory/database that validates checksums or row counts and reports freshness to Prometheus/alerting.
- Alert immediately if no successful snapshot appears within `26h` (dead-man's switch).
