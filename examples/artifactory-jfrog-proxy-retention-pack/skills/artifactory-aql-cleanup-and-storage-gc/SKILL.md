---
name: artifactory-aql-cleanup-and-storage-gc
description: Stop Artifactory storage bills from growing indefinitely using AQL unused-artifact cleanup, max unique snapshots, and scheduled trash/binary GC.
---
# Storage Hygiene & Retention Automation

## Capacity Controls
- Enforce `Max Unique Snapshots` (e.g. `5–10`) on Maven/Docker snapshot/dev local repositories and automate AQL cleanup policies purging dev/PR builds unused (`stat.downloaded`) for >30–60 days while protecting promoted release repos (`prod-local`).
- Remember Artifactory uses checksum-based deduplicated filestores: deleting a reference moves it to Trash Can first, so schedule both **Empty Trash** and **Binary Garbage Collection** to reclaim physical S3/disk space.
- Separate immutable `*-release-local` repos (delete permission revoked for CI tokens) from mutable `*-staging-local` repos and promote verified builds via `jf rt bpr` / REST promotion APIs.
