---
name: online-config-reload-and-prometheus-metrics
description: Reload PgCat pgcat.toml cleanly via SIGHUP/ADMIN RELOAD and alert on client wait queues.
---
# Zero-Downtime Config Reloads & Prometheus Pool Telemetry

## Operational Guidance
- Apply replica additions or pool_size updates via SIGHUP or the PgCat admin console (RELOAD) rather than restarting the process so existing client connections drain without dropped transactions.
- Scrape PgCat Prometheus metrics (pgcat_pool_waiting_clients, pgcat_server_banned, pgcat_transaction_duration_ms) and alert when waiting clients remain non-zero for more than 15 seconds.
