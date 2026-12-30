---
name: avoid-unbounded-file-hash-scans
description: Constrain osquery file, hash, and yara table predicates to exact paths rather than recursive root globs.
---
# Safe SQL Query Authoring: Bounding File & Hash Scans

## Operational Guidance
- Never run recursive SELECT * FROM file/hash WHERE path LIKE '/%%' across production hosts; constrain every file, hash, and yara query to narrow explicit directories and review query performance scores in FleetDM before enabling fleet-wide.
- Enable osquery audit/eBPF process_events and socket_events selectively with bounded --events_max caps and short expiration windows so high-churn CI/container hosts do not bloat local RocksDB event stores.
