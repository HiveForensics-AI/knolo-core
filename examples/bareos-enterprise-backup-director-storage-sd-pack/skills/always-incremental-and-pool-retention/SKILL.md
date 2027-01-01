---
name: always-incremental-and-pool-retention
description: Eliminate heavy weekly full backups with Bareos Always-Incremental consolidation jobs.
---
# Always-Incremental Pools & Consolidation Scheduling

## Operational Guidance
- Configure separate AI-Incremental and AI-Consolidated pools with Always Incremental Max Full Age and Max Full Consolidations capped per run to avoid I/O storms.
- Set Maximum Volume Bytes and Recycle = yes explicitly on disk pools so expired backups actually return space to storage volumes.
