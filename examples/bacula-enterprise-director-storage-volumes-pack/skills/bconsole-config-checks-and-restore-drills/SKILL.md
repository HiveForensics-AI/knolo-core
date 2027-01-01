---
name: bconsole-config-checks-and-restore-drills
description: Prove backup integrity continuously rather than discovering broken jobs during an outage.
---
# Config Validation, Verify Jobs & Automated Restore Drills

## Operational Guidance
- Run bacula-dir -t and bacula-sd -t in CI before reloading configs and monitor failed/warning job terminations via bconsole messages.
- Schedule periodic Verify Level=VolumeToCatalog jobs and automated non-interactive bconsole restore tests into an isolated scratch directory.
