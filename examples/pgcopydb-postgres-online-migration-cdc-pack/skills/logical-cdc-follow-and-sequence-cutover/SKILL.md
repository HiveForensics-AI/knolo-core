---
name: logical-cdc-follow-and-sequence-cutover
description: Use pgcopydb clone --follow with logical replication slots to minimize production cutover downtime to seconds.
---
# Logical CDC Follow Mode & Zero-Drift Sequence Cutover

## Operational Guidance
- Run pgcopydb clone --follow using wal_level=logical and a dedicated replication slot (test_decoding/wal2json) so ongoing writes stream into the target while indexes finish building.
- At cutover, pause application writes briefly, wait for pgcopydb follow replay lag to reach zero, explicitly verify sequence values (pgcopydb copy sequences), and run ANALYZE before routing traffic.
