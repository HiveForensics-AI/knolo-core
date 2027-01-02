---
name: r2-lifecycle-multipart-and-sippy
description: Eliminate hidden R2 storage bloat from abandoned uploads using multipart lifecycle rules and migrate off AWS S3 smoothly with Sippy.
---
# Lifecycle Rules & S3 Migration

## Storage Governance
- Attach an `AbortIncompleteMultipartUpload` lifecycle rule (`daysAfterInitiation: 1`–`7`) on every R2 bucket so interrupted browser/SDK multipart uploads do not silently accumulate orphaned billable storage.
- Add prefix-scoped object expiration rules (`tmp/`, `exports/`) for ephemeral generated downloads.
- Use Cloudflare **Sippy** (incremental copy-on-read from S3/GCS) paired with `rclone` batch backfill to migrate multi-terabyte buckets to zero-egress R2 without downtime.
