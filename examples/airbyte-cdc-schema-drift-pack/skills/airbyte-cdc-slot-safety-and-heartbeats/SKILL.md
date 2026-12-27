---
name: airbyte-cdc-slot-safety-and-heartbeats
description: Prevent PostgreSQL WAL disk exhaustion under Airbyte/Fivetran CDC by configuring heartbeat tables, max_slot_wal_keep_size, and dedicated read replicas.
---
# ELT Log-Based CDC & WAL Safety

## Source Database Protection
- Point `airbyte` / Fivetran CDC connectors at a dedicated read replica (or carefully monitored primary) using a dedicated least-privilege replication user (`SELECT` only on allowlisted tables + replication permission).
- Configure a periodic **heartbeat table** for PostgreSQL logical replication slots so low-traffic databases still advance the slot LSN and release old WAL segments, paired with `max_slot_wal_keep_size` + disk-usage paging.
- Prefer log-based CDC over `updated_at` cursor polling whenever you need hard `DELETE` capture (`_ab_cdc_deleted_at` / `_fivetran_deleted`) without full-table refreshes.
