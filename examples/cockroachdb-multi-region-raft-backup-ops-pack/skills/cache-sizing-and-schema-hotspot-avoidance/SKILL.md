---
name: cache-sizing-and-schema-hotspot-avoidance
description: Eliminate single-range write hotspots and prevent container OOM kills.
---
# Pebble Cache Sizing, UUID/Hash Keys & Contention Triage

## Operational Guidance
- Set --cache=.25 and --max-sql-memory=.25 explicitly inside containers and use UUIDv4 or hash-sharded indexes instead of monotonically increasing SERIAL primary keys.
- Inspect crdb_internal.transaction_contention_events and EXPLAIN ANALYZE to resolve hot-row lock waits and full-table scans.
