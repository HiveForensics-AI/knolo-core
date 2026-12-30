---
name: snapshot-verify-and-restore-drills
description: Run percentage-based blob verification and isolated restore smoke tests after every backup cycle.
---
# Automated Blob Verification & Isolated Restore Testing

## Operational Guidance
- Schedule `kopia snapshot verify --verify-files-percent=5 --parallel=4` daily and `100%` monthly to catch silent bit-rot or missing object-store chunks before an incident makes recovery urgent.
- Automate weekly `kopia snapshot restore` of the latest manifest into an ephemeral scratch directory and validate checksums or database `pg_restore --list` output so recovery time and key validity are continuously proven.
