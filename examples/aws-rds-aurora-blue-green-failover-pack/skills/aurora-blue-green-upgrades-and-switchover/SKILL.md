---
name: aurora-blue-green-upgrades-and-switchover
description: Execute major-version AWS Aurora upgrades with sub-minute cutover using Blue/Green deployments, logical replication lag checks, and read-only smoke tests.
---
# AWS Aurora Blue/Green Zero-Downtime Upgrades

## Upgrade Discipline
- Use AWS `aurora` Blue/Green deployments for major PostgreSQL/MySQL engine upgrades and risky schema changes so replication stays warm and cutover completes in under 60 seconds.
- Verify `AuroraReplicaLag` is near zero, ensure no long-running transactions hold open locks, and keep the Green cluster strictly read-only until switchover so binary/logical replication never breaks.
- Set a bounded `--switchover-timeout` (e.g. `300s`) and run post-switchover `ANALYZE` immediately on PostgreSQL because optimizer statistics do not copy across major upgrades.
