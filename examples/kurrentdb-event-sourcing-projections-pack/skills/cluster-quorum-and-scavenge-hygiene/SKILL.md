---
name: cluster-quorum-and-scavenge-hygiene
description: Operate 3-node KurrentDB Raft/Paxos clusters with scheduled chunk scavenging and TLS gossip.
---
# Cluster Quorum Stability & Chunk Scavenging Operations

## Operational Guidance
- Run 3-node KurrentDB clusters across availability zones with mutual TLS gossip certificates, Dedicated NVMe storage, and regular online backups of the chaser.chk and chunk files in documented order.
- Apply explicit $maxAge or $maxCount stream metadata on ephemeral telemetry streams and schedule off-peak scavenge jobs with throttle limits so deleted chunks reclaim disk space without causing election timeouts.
