---
name: vmbackup-incremental-s3-and-downsampling
description: Take instant zero-lock backups using VictoriaMetrics snapshot APIs.
---
# vmbackup Incremental S3 Backups & Retention Filters

## Operational Guidance
- Schedule vmbackup pointing at vmstorage -snapshot.createURL to upload fast incremental server-side snapshots to S3/GCS, verifying periodic vmrestore drills.
- Monitor vm_rows_ignored_total, vm_slow_row_inserts_total, and vm_free_disk_space_bytes via official VictoriaMetrics alert rules.
