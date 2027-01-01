---
name: gossip-ha-and-watchdog-heartbeat
description: Ensure alerting stays operational during control-plane failures.
---
# Alertmanager Gossip Mesh HA & Watchdog Dead-Man Switch

## Operational Guidance
- Deploy 3 Alertmanager replicas peered over the gossip mesh (--cluster.peer) and point every Prometheus server to all 3 endpoints rather than behind a load balancer so silences and dedup state sync.
- Route an always-firing Watchdog alert to an external heartbeat monitor (PagerDuty/Healthchecks) to detect broken alerting pipelines immediately.
