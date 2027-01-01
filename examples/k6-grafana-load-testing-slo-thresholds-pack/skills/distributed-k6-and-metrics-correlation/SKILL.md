---
name: distributed-k6-and-metrics-correlation
description: Correlate load-generator spikes directly against server CPU/DB graphs.
---
# Distributed k6 Operator Runs & Prometheus Remote-Write Correlation

## Operational Guidance
- Stream k6 metrics via experimental-prometheus-rw tagged with commit SHA and test run ID so load test overlays appear alongside backend Grafana panels.
- Size load-generator ephemeral ports and open file descriptors (ulimit -n) so client saturation never masquerades as server latency.
