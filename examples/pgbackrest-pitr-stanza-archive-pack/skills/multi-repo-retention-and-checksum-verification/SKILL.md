---
name: multi-repo-retention-and-checksum-verification
description: Use dual pgBackRest repositories, differential/incremental schedules, and page-level checksum validation.
---
# Multi-Repository Retention & Page-Checksum Backup Integrity

## Operational Guidance
- Configure repo1 (fast regional S3 with repo1-retention-full=4) and repo2 (cross-region immutable bucket) with aes-256-cbc cipher so backups survive both regional outages and credential compromise.
- Run PostgreSQL with --data-checksums so pgBackRest validates every 8 KB page checksum during backup and catches silent storage corruption before corrupt blocks enter backup history.
