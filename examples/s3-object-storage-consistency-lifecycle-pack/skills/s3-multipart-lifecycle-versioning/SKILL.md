---
name: s3-multipart-lifecycle-versioning
description: Eliminating hidden storage bills with AbortIncompleteMultipartUpload rules and protecting backups with Object Lock.
---

# S3 AbortIncompleteMultipartUpload Lifecycle, Versioning & Object Lock

## Cost & Ransomware Protection
- Attach an `AbortIncompleteMultipartUpload` lifecycle rule (`DaysAfterInitiation: 7`) on every bucket; crashed multipart uploads remain invisible to standard ListObjectsV2 while billing full storage indefinitely.
- Pair Bucket Versioning with noncurrent-version expiration rules and S3 Object Lock (Compliance or Governance retention) on audit logs and disaster-recovery snapshots.
