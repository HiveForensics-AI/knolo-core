---
name: automated-pitr-restore-and-verify
description: Prove point-in-time recoverability continuously before an incident happens.
---
# pgBackRest Verify & Automated PITR Recovery Drills

## Operational Guidance
- Run pgbackrest --stanza=main verify periodically to check backup manifest checksums and WAL continuity across the repository.
- Automate staging PITR drills using pgbackrest --stanza=main --type=time --target='...' --delta restore and smoke-test recovered table integrity.
