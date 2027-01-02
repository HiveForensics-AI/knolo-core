---
name: cloud-sql-pitr-storage-and-query-insights
description: Prevent Cloud SQL disk-full outages and recover from accidental drops using PITR, disk auto-increase caps, deletion protection, and Query Insights.
---
# Backup, Storage & Performance Hygiene

## Operations
- Enable **Point-in-Time Recovery (PITR)** (`point_in_time_recovery_enabled = true`, 7–14 days transaction log retention), cross-region automated backups, and `deletion_protection = true` on every production instance.
- Enable `disk_autoresize = true` with an explicit `disk_autoresize_limit` (remember Cloud SQL disks can grow automatically but can **never** shrink without dump/restore!) and alert at `75%` disk utilization.
- Enable **Query Insights** (with `record_application_tags = true` / SQLCommenter) to trace top CPU and lock-wait queries back to specific microservice routes.
