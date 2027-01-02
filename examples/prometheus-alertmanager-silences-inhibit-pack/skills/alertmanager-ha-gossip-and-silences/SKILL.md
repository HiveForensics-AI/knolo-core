---
name: alertmanager-ha-gossip-and-silences
description: Prevent duplicate notifications and missed pages in Alertmanager HA by pointing Prometheus at every replica directly and enforcing bounded silences.
---
# Alertmanager HA Mesh & Silence Governance

## High Availability
- Run 3 Alertmanager replicas connected via gossip mesh (`--cluster.peer=...`) and configure **every** Prometheus server to send alerts to **all 3** Alertmanager endpoints directly (never hide Alertmanager replicas behind a round-robin load balancer, which breaks deduplication and silence replication).
- Require every manual Silence to carry an owner, incident/ticket comment, and short expiry (`<= 24h`)—never create year-long silences to hide broken alerts.
- Monitor `alertmanager_cluster_members` and `alertmanager_notifications_failed_total` so a broken PagerDuty/Slack webhook key pages via fallback immediately.
