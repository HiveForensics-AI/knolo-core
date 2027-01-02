---
name: linux-tcp-backlog-ephemeral-ports
description: Aligning net.core.somaxconn with app listen() backlog, widening ip_local_port_range, and avoiding unsafe tcp_tw_recycle.
---

# Linux somaxconn, SYN Backlog & Ephemeral Port Range Headroom

## High-Concurrency Connection Tuning
- Raise `net.core.somaxconn` and `net.ipv4.tcp_max_syn_backlog` *and* match the application `listen()` backlog (since the kernel clamps to `min(backlog, somaxconn)`); watch `ListenOverflows` and `ListenDrops` in `/proc/net/netstat`.
- Widen `net.ipv4.ip_local_port_range` (e.g., `10240 65535`) on proxies making many outbound connections, prefer HTTP keepalive pools over churn, and never enable removed/broken `tcp_tw_recycle`.
