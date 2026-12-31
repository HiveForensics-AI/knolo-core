---
name: timescaledb-hypertables-and-housekeeper-tuning
description: Pair Zabbix PostgreSQL with TimescaleDB hypertables and native compression to eliminate housekeeper I/O storms.
---
# TimescaleDB Hypertable Compression & Housekeeper Hygiene

## Operational Guidance
- Convert Zabbix history and trends tables to TimescaleDB hypertables with automatic chunk compression enabled so expired data drops whole chunks instantaneously instead of running slow DELETE housekeeper scans.
- Monitor zabbix[process,history syncer,avg,busy] and zabbix[wcache,history,pfree]; scale StartDBSyncers and HistoryCacheSize together with PostgreSQL shared_buffers/work_mem.
