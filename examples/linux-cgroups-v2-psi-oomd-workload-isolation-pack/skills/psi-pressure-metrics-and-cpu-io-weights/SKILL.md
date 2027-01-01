---
name: psi-pressure-metrics-and-cpu-io-weights
description: Measure true resource contention instead of guessing from raw CPU utilization.
---
# PSI (CPU/Memory/IO) Stall Monitoring & IOWeight Isolation

## Operational Guidance
- Scrape /proc/pressure/{cpu,memory,io} (some/full avg10/avg60) in Prometheus to catch real memory reclaim or NVMe saturation long before load average alarms.
- Assign explicit CPUWeight and IOWeight (with BFQ or kyber/mq-deadline schedulers) so background backups never starve foreground database latency.
