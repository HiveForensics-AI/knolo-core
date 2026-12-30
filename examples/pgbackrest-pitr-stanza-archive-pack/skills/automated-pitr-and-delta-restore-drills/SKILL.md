---
name: automated-pitr-and-delta-restore-drills
description: Validate RPO/RTO via automated pgBackRest PITR restores using --delta, --type=time, and recovery verification.
---
# Automated PITR Restore Verification & Delta Recovery Speedups

## Operational Guidance
- Test pgbackrest --stanza=main --type=time --target-action=promote restore weekly on an ephemeral host and run pg_amcheck against restored indexes to prove backups are truly recoverable.
- Use --delta during standby rebuilds or failed-primary rewinds so pgBackRest hashes existing data files and downloads only changed blocks instead of transferring terabytes from scratch.
