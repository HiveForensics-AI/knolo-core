---
name: sqlite-wal-single-node-and-s3-offload
description: Keep PocketBase pb_data on local NVMe SSDs (never NFS), offload uploads to S3, and bound batch writes.
---
# Local NVMe SQLite WAL Hygiene & S3 File Offload

## Operational Guidance
- Always host PocketBase pb_data on dedicated local SSD/NVMe storage (never multi-mount NFS/EFS, which breaks SQLite file locking) and run exactly one writer instance per database.
- Configure PocketBase S3-compatible storage for user file uploads and automated zip backups so pb_data stays compact and restores complete in seconds.
