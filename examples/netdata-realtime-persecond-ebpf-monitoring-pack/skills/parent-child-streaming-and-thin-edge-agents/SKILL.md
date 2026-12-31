---
name: parent-child-streaming-and-thin-edge-agents
description: Offload storage, ML anomaly detection, and alerting from Netdata Child nodes onto centralized Parent clusters.
---
# Parent/Child Streaming & Thin Edge Child Footprint

## Operational Guidance
- Configure Netdata Child nodes with [db] mode = none (or ram) and [web] mode = none, streaming compressed per-second metrics over TLS with dedicated API keys to HA Netdata Parent nodes so edge RAM/CPU overhead stays minimal.
- Deploy redundant Netdata Parents behind a load balancer or active-active replication so losing one Parent retains complete alert evaluation and multi-month historical charts.
