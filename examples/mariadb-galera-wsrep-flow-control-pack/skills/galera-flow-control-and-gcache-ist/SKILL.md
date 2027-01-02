---
name: galera-flow-control-and-gcache-ist
description: Eliminate cluster-wide write freezes in Galera by monitoring wsrep_flow_control_paused, sizing gcache for IST over SST, and chunking large DML.
---
# Flow Control & Fast IST Recovery

## Performance Guardrails
- Alert whenever `wsrep_flow_control_paused > 0.05` (5% paused time)—a single slow node with lagging applier threads (`wsrep_local_recv_queue`) broadcasts Flow Control `PAUSE` events that freeze writes across the entire cluster; tune `wsrep_slave_threads` (~2–4x CPU cores) and isolate heavy backups/reports onto a dedicated async replica.
- Size `gcache.size` generously (e.g. `4G–16G`, covering several hours of peak write traffic) so a rebooted node catches up via fast Incremental State Transfer (**IST**) instead of a full mariabackup Snapshot State Transfer (**SST**).
- Chunk bulk `UPDATE`/`DELETE` batches to 1,000–5,000 rows (`wsrep_max_ws_rows` / `wsrep_max_ws_size`) because huge writesets stall certification and blow memory.
