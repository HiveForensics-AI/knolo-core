---
name: scheduled-restore-drills-and-slis
description: Verify backups actually boot cleanly before an outage forces a live recovery.
---
# Automated Staging Restore Drills & Failure Alerts

## Operational Guidance
- Schedule periodic restores into an isolated scratch cluster using velero restore create --namespace-mappings to validate CRDs, PVs, and ingress dependencies.
- Alert on velero_backup_failure_total, velero_backup_partial_failure_total, and stale velero_backup_last_successful_timestamp metrics.
