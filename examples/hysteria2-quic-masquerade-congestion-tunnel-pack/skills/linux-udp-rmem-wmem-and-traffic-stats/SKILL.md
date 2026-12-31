---
name: linux-udp-rmem-wmem-and-traffic-stats
description: Tune Linux net.core.rmem_max/wmem_max for high-throughput QUIC and isolate the trafficStats API on loopback.
---
# Linux QUIC UDP Buffer Tuning & Loopback Traffic Stats

## Operational Guidance
- Raise net.core.rmem_max and net.core.wmem_max (e.g., 16777216) via sysctl on Linux hosts so high-BDP QUIC streams avoid kernel UDP receive-buffer packet drops.
- Bind trafficStats.listen strictly to 127.0.0.1 with a strong secret token and run hysteria server under a dedicated unprivileged systemd service.
