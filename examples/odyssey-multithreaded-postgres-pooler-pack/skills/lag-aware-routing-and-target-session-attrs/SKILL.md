---
name: lag-aware-routing-and-target-session-attrs
description: Use Odyssey replication-lag watchdogs and target_session_attrs read-write/read-only routing.
---
# Replication-Lag Watchdogs & Primary/Replica Routing

## Operational Guidance
- Configure Odyssey storage watchdogs with explicit lag-polling intervals and max-lag thresholds so read-only connections automatically shift off replicas that fall behind during large batch writes.
- Support client target_session_attrs (read-write vs prefer-standby) across multi-host storage definitions so failover promotions route writes to the new primary automatically.
