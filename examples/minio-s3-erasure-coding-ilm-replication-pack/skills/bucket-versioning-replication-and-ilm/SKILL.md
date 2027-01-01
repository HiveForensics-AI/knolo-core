---
name: bucket-versioning-replication-and-ilm
description: Protect immutable backups from ransomware and expire stale versions automatically.
---
# Active-Active Replication, Object Lock & ILM Tiering

## Operational Guidance
- Enable Bucket Versioning with Object Lock (Compliance or Governance mode) for immutable database backups alongside ILM rules expiring noncurrent versions.
- Configure MinIO site-to-site replication with bandwidth caps so cross-region sync never starves foreground S3 reads.
