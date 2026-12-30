---
name: zone-aware-layout-and-staged-rebalancing
description: Stage and inspect Garage cluster layout changes before applying them so zone-aware 3x replication remains intact.
---
# Zone-Aware Cluster Layouts & Staged Rebalancing

## Operational Guidance
- Assign every Garage node an explicit -z <zone> and capacity (-c 500G) matching its real disk budget, keeping replication_factor = 3 across at least 3 failure zones so any single zone outage still satisfies quorum.
- Always run garage layout show to inspect staged partition assignments and verify zero data-loss warnings before executing garage layout apply --version N, and wait for resync queues to drain before retiring old nodes.
