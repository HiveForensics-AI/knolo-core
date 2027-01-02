---
name: zero-downtime-major-upgrade-cutover
description: Execute blue-green PostgreSQL major version cutovers with sequence advancement and checksum verification.
---
# Zero-Downtime Major Version Cutover & Sequence Synchronization

## Safe Cutover Checklist
- Remember that PostgreSQL logical replication (prior to sequence replication support) does not continuously sync `SERIAL`/`IDENTITY` sequence values; pause writes briefly at cutover, advance target sequences past `MAX(id) + 1000`, and verify row counts/hashes before routing traffic.
- Keep `wal_level = logical` and freeze DDL changes during the final catch-up window because PostgreSQL logical replication does not automatically replicate DDL statements.
