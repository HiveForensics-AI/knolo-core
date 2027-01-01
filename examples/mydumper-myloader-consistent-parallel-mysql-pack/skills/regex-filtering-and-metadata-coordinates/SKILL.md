---
name: regex-filtering-and-metadata-coordinates
description: Exclude transient audit/cache tables and capture exact replica bootstrap coordinates.
---
# Selective Regex Filtering & Binlog Metadata Capture

## Operational Guidance
- Use --regex to exclude system schemas and pass --triggers --events --routines explicitly when migrating application schemas across cloud RDS/Aurora targets.
- Inspect the generated metadata file for SHOW MASTER STATUS / GTID_EXECUTED coordinates before seeding a new read replica with CHANGE REPLICATION SOURCE TO.
