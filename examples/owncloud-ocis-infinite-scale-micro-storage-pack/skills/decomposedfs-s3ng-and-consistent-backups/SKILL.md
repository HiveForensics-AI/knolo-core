---
name: decomposedfs-s3ng-and-consistent-backups
description: Pair ownCloud oCIS DecomposedFS metadata on fast POSIX SSDs with S3NG blob storage and consistent snapshots.
---
# DecomposedFS Metadata + S3NG Blobs & Consistent Backups

## Operational Guidance
- Use the s3ng storage driver so file blobs live durably on S3/Ceph/MinIO while DecomposedFS metadata sits on low-latency SSD/NVMe with synchronized point-in-time snapshots (LVM/ZFS/CSI VolumeSnapshot) + S3 bucket versioning.
- Remember that oCIS has no SQL database: backing up the storage-users metadata tree alongside the S3 blob bucket and oCIS config/keys is critical for coherent disaster recovery.
