---
name: wal-slot-safety-and-row-checksum-verification
description: Monitor source pg_wal retention during long pgcopydb clones and verify row counts/checksums before switching.
---
# Source WAL Safety & Pre-Cutover Parity Verification

## Operational Guidance
- Monitor pg_replication_slots retained WAL size on the source primary throughout the clone phase and keep a clean abort/drop-slot procedure ready if target disk or network stalls.
- Validate table row counts, extensions, roles, and pg_stat_user_tables parity in a staging rehearsal before scheduling the production cutover window.
