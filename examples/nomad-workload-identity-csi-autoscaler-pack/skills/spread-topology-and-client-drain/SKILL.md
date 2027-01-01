---
name: spread-topology-and-client-drain
description: Distribute workloads across failure domains and patch client nodes safely.
---
# Multi-AZ Spread Stanzas & Graceful Node Drains

## Operational Guidance
- Combine constraint distinct_hosts with spread on node.datacenter or availability zone metadata so single rack failures never take down all task replicas.
- Use nomad node drain -enable -deadline 10m during OS maintenance so allocations migrate cleanly before reboot.
