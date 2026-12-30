---
name: rocksdb-backups-and-tls-password-hardening
description: Protect Faktory RocksDB data volumes with backups, strong FAKTORY_PASSWORD auth, and internal TLS.
---
# RocksDB Volume Persistence, Auth Hardening & Dead-Queue Alerts

## Operational Guidance
- Mount Faktory RocksDB storage on reliable encrypted persistent SSDs with scheduled filesystem snapshots, enforce strong FAKTORY_PASSWORD authentication over TLS, and keep the Web UI (port 7420) strictly behind internal VPN/SSO.
- Scrape Faktory /metrics or INFO stats continuously and alert on growing dead-set counts, busy worker saturation, and queue latency above SLA.
