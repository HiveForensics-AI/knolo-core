# CSI Volume Snapshots vs Kopia File-Level Backups

## Achieving Application-Consistent Stateful Backups
- Prefer native **CSI VolumeSnapshots** with `--snapshot-move-data` (data mover) so point-in-time block snapshots are shipped durably into off-cluster S3/GCS object storage rather than staying tied to a single availability zone.
- For stateful databases (PostgreSQL, MySQL, MongoDB) on mounted PVCs, attach Velero `pre.hook.backup.velero.io` / `post.hook.backup.velero.io` annotations to flush buffers (`CHECKPOINT`, `fsfreeze`, or logical dump) before snapshot capture; crash-consistent snapshots alone risk WAL/table drift across multi-PVC clusters.
- Explicitly annotate ephemeral cache PVCs with `backup.velero.io/backup-volumes-excludes` so multi-terabyte scratch disks do not blow up backup windows and storage bills.\n