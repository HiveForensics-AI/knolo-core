---
name: metastore-ha-and-snapshot-governance
description: Back Polaris with transactional relational persistence and coordinate Iceberg snapshot expiration safely.
---
# Transactional Metastore Persistence & Snapshot Governance

## Operational Guidance
- Deploy stateless Apache Polaris API pods over a backed-up relational metastore (PostgreSQL/EclipseLink or JDBC persistence) rather than in-memory storage so catalog metadata survives restarts cleanly.
- Schedule Iceberg expire_snapshots and remove_orphan_files maintenance jobs through a single governed maintenance principal with generous older_than windows (e.g. 7 days) to avoid colliding with long-running analytical readers.
