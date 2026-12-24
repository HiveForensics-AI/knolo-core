# Longhorn Disaster Recovery Volumes & Failover Drills

## Operational Rules
- Maintain standby Disaster Recovery (DR) volumes in the secondary cluster synced incrementally from the shared S3 backup target for RPO-critical workloads.
- Verify standby DR volumes remain in `standby` mode until failover is declared; activating a DR volume detaches it from incremental sync and transitions it to read-write.
- Document and rehearse CSI PV/PVC rebinding after DR volume activation so StatefulSets mount the recovered block device cleanly.
- Record measured RPO lag (`lastBackupAt` vs primary write timestamp) and RTO activation time during quarterly failover drills.

## Verification Checklist
- Confirm standby DR volumes continuously advance `lastBackup` in sync with primary cluster backups.
- Execute a non-destructive DR activation test in staging and validate filesystem integrity with `fsck`.\n