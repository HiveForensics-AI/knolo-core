---
name: heartbeat-keepalives-and-hot-reload-config
description: Tune rathole heartbeat intervals for NAT firewalls and leverage live TOML hot-reload for zero-downtime service edits.
---
# NAT Keepalive Tuning & Zero-Downtime TOML Hot-Reload

## Operational Guidance
- Set heartbeat_interval and heartbeat_timeout (e.g., 30s / 40s) plus tcp.keepalive_secs below ISP CGNAT idle thresholds so silent connection drops reconnect within seconds.
- Take advantage of rathole's file-watching hot-reload to add or remove individual tunnel services in server.toml/client.toml without severing active SSH or HTTPS streams.
