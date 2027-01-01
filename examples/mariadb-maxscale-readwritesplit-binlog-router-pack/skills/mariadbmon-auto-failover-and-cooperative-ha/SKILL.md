---
name: mariadbmon-auto-failover-and-cooperative-ha
description: Prevent split-brain promotions across multi-MaxScale deployments using cooperative locking.
---
# mariadbmon Automatic Failover & Cooperative Monitoring

## Operational Guidance
- Enable auto_failover=true, auto_rejoin=true, and cooperative_monitoring_locks=majority_of_all when running two or more MaxScale instances.
- Keep enforce_read_only_slaves=true and verify GTID strict mode across all MariaDB nodes before permitting automated primary switchovers.
