---
name: s3-lfs-packages-and-atomic-backups
description: Offload Forgejo LFS, attachments, and OCI/npm packages to S3 and schedule verified database + repo backups.
---
# S3 Object Storage Offload & Consistent Forge Backup Drills

## Operational Guidance
- Configure Forgejo [storage] to store Git LFS objects, release attachments, Actions artifacts, and container packages in S3/MinIO so local server disks hold only fast bare Git repositories.
- Pair PostgreSQL logical/PITR backups with consistent Git repository snapshots (avoiding raw uncoordinated rsync of busy repos) and run periodic restore drills to verify hook and SSH key integrity.
