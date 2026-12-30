---
name: read-write-query-rules-and-multiplexing
description: Author deterministic mysql_query_rules for read/write splitting while preventing multiplexing disablement traps.
---
# Deterministic Query Rules & Multiplexing Hygiene

## Operational Guidance
- Route SELECT FOR UPDATE and writes to writer_hostgroup with apply=1 before matching generic SELECT rules to reader_hostgroup, and pin critical read-after-write flows via transaction_persistent=1.
- Audit stats_mysql_connection_pool and stats_mysql_global for ConnPool_get_conn_failure and avoid session user variables or temporary tables in pooled queries that permanently disable multiplexing on a client connection.
