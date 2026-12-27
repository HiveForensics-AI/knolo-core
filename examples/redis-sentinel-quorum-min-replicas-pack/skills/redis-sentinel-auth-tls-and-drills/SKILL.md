---
name: redis-sentinel-auth-tls-and-drills
description: Prevent failed Redis promotions during real outages by aligning masterauth/requirepass across all nodes and rehearsing SENTINEL FAILOVER.
---
# Auth Parity & Failover Rehearsal

## Operational Verification
- Configure identical `requirepass` / ACL users and `masterauth` on **both** the primary and every replica (plus `sentinel auth-pass` / `sentinel auth-user`)—if `masterauth` is missing on the current primary, it will fail to rejoin as a replica after a failover!
- Set `replica-serve-stale-data no` if serving stale cached auth/rate-limit data after a link loss is worse than failing closed.
- Rehearse `SENTINEL FAILOVER <master-name>` quarterly in staging/production maintenance windows to verify client reconnect latency and zero lingering writes to the old primary.
