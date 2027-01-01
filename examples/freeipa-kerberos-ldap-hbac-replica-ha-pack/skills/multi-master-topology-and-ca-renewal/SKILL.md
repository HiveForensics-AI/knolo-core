---
name: multi-master-topology-and-ca-renewal
description: Design resilient FreeIPA replica meshes with redundant CA and KRA roles and monitored certmonger renewals.
---
# Multi-Master Replica Topology & CA Renewal Server

## Operational Guidance
- Maintain at least two FreeIPA servers with both CA and DNS/KDC roles and inspect ipa topologysegment-find to ensure no single node forms a replication bridge.
- Monitor getcert list across all replicas so Dogtag subsystem certificates auto-renew smoothly before expiry on the designated CA renewal master.
