---
name: row-binlog-gtid-and-schema-database-durability
description: Require binlog_format=ROW, binlog_row_image=FULL, and GTID mode while backing up Maxwell's schema tracking DB.
---
# MySQL ROW Binlog Prerequisites, GTID & Schema DB Durability

## Operational Guidance
- Configure source MySQL with binlog_format=ROW, binlog_row_image=FULL, gtid_mode=ON, and binlog_expire_logs_seconds >= 72h so Maxwell captures complete before/after row payloads and survives replica failovers cleanly via GTID.
- Host Maxwell's schema_database on a backed-up MySQL instance (not ephemeral container storage) and assign unique client_id values when running multiple Maxwell instances against one cluster.
