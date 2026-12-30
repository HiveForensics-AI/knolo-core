---
name: zero-alpha-quorum-and-raft-groups
description: Deploy 3 Dgraph Zero voters and 3-replica Alpha Raft groups across zones for automatic predicate failover.
---
# Dgraph Zero/Alpha Quorum Topology & Raft Group Sizing

## Operational Guidance
- Run 3 Dgraph Zero nodes across availability zones (--replicas=3) alongside Alpha groups of 3 replicas each so both transaction timestamp oracles and posting-list Raft groups tolerate single-zone outages.
- Keep --rebalance_interval enabled carefully and monitor Zero /state tablet distribution so heavily mutated predicates split across Alpha groups without causing constant cross-group move storms.
