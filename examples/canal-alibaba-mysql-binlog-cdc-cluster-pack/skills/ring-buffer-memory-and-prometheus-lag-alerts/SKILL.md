---
name: ring-buffer-memory-and-prometheus-lag-alerts
description: Size Canal memory.buffer.size and JVM heap together and alert on binlog delay seconds.
---
# Ring-Buffer Memory Sizing & Binlog Delay Alerting

## Operational Guidance
- Align canal.instance.memory.buffer.size (power of two) and memory.buffer.memunit with container JVM Xmx so wide TEXT/BLOB updates never trigger OutOfMemoryError.
- Scrape Canal's Prometheus metrics endpoint (canal_instance_delay_time, canal_instance_get_blocking_time) and alert when replication delay exceeds SLA thresholds.
