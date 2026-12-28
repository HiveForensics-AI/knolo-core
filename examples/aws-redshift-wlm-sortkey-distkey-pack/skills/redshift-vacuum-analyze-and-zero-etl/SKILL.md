---
name: redshift-vacuum-analyze-and-zero-etl
description: Keep Redshift query plans accurate and tables bloat-free using MERGE/staging upserts, monitoring SVV_TABLE_INFO unsorted/stats_off, and IAM role COPY auth.
---
# Maintenance & Governance

## Operations
- Perform upserts by `COPY`ing into a `TEMP` staging table (`LIKE target`) followed by atomic `MERGE` (or `DELETE` + `INSERT` inside a single `BEGIN...COMMIT` transaction) rather than individual `UPDATE` statements.
- Monitor `SVV_TABLE_INFO` for high `unsorted` or `stats_off` percentages and `STL_ALERT_EVENT_LOG` for missing stats, ghost rows, or disk-spilling hashes.
- Authenticate S3 `COPY`/`UNLOAD` exclusively via attached IAM Roles (`IAM_ROLE default`), never embedded AWS access keys.
