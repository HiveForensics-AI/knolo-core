---
name: cruise-control-safe-rebalancing
description: Automate partition rebalancing via Strimzi KafkaRebalance CRDs with bandwidth throttles and approval gates.
---
# Cruise Control Rebalance Approval & Replication Throttling

## Operational Guidance
- Keep KafkaRebalance proposals in ProposalReady until operators verify leader movement count and disk-balance delta, then apply strimzi.io/rebalance=approve rather than blind auto-approval.
- Cap replicationThrottle (50-100 MB/s per broker) in KafkaRebalance specs so partition migrations do not saturate NVMe write bandwidth or push consumer end-to-end latency above SLO.
