---
name: scoped-bucket-keys-and-lifecycle-cleanup
description: Bind dedicated Garage access keys per bucket with quotas and abort stale multipart uploads automatically.
---
# Per-Bucket Least-Privilege Keys, Quotas & Repair Hygiene

## Operational Guidance
- Create dedicated access keys per application (garage key create) and grant only --read/--write on specific buckets (garage bucket allow), setting --max-size and --max-objects quotas to contain runaway writers.
- Monitor garage repair --all-nodes status and enable S3 lifecycle rules (AbortIncompleteMultipartUpload) so failed client uploads do not leave orphaned blocks consuming cluster capacity.
