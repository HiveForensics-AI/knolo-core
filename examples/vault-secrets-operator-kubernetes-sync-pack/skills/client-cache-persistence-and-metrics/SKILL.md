---
name: client-cache-persistence-and-metrics
description: Enable VSO encrypted client cache persistence and monitor lease-renewal failure metrics via Prometheus.
---
# Encrypted Client Cache Persistence & Lease-Failure Alerting

## Operational Guidance
- Enable VSO clientCache with persistent encrypted storage for high-scale clusters so VSO operator restarts do not immediately revoke and re-issue hundreds of active dynamic database leases at once.
- Alert on VSO Prometheus sync/renewal error counters and verify destination.overwrite=true is never pointed at pre-existing unrelated Kubernetes Secrets.
