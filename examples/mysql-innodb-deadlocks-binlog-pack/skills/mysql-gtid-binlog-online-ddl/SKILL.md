---
name: mysql-gtid-binlog-online-ddl
description: Running GTID + ROW binlog replication and executing large ALTER TABLE migrations safely with INSTANT/INPLACE or gh-ost.
---

# MySQL GTID Replication, Semisync Durability & Online Schema Migrations

## Safe Replication & DDL
- Standardize on `gtid_mode=ON`, `enforce_gtid_consistency=ON`, and `binlog_format=ROW` (`binlog_row_image=MINIMAL` or `FULL` for CDC) with `super_read_only=ON` on replicas.
- For multi-gigabyte tables where `ALGORITHM=INSTANT` is unsupported, use `gh-ost` or `pt-online-schema-change` with replica-lag throttling so migrations do not stall replication or hold metadata locks.
