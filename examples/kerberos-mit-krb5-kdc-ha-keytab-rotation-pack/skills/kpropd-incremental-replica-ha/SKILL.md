---
name: kpropd-incremental-replica-ha
description: Keep standby KDC replicas continuously synchronized without full database dumps.
---
# Incremental iprop (kpropd) Primary-to-Replica Sync

## Operational Guidance
- Enable iprop_enable = true with iprop_log_file and sized iprop_ulogsize on primary and replica KDCs so password changes and lockouts propagate within seconds.
- Publish _kerberos._tcp / _kerberos._udp DNS SRV records pointing to all KDC replicas and test failover with kinit when the primary KDC is stopped.
