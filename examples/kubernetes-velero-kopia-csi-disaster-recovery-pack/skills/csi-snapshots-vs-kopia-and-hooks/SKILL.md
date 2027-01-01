---
name: csi-snapshots-vs-kopia-and-hooks
description: Take application-consistent Kubernetes PV backups without corrupting running databases.
---
# CSI Volume Snapshots, Kopia FS Backups & Quiesce Hooks

## Operational Guidance
- Prefer CSI native VolumeSnapshots for block volumes (or Kopia File System Backups for EFS/NFS/host-agnostic portability) and attach pre/post backup hooks to flush/freeze stateful apps.
- Exclude ephemeral caches, Velero own namespaces, and operator-regenerated transient pods via label selectors and backup.velero.io/backup-volumes-excludes.
