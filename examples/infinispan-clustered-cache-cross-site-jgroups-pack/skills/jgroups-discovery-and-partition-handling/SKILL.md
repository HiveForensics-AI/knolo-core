---
name: jgroups-discovery-and-partition-handling
description: Ensure reliable cluster formation in Kubernetes/cloud networks and guard against split-brain.
---
# JGroups Stack Tuning & Partition Handling Modes

## Operational Guidance
- Use DNS_PING or KUBE_PING with TCP/TCP_NIO2 stacks in cloud environments where UDP multicast is blocked, and enable JGroups ASYM_ENCRYPT/SSL_KEY_EXCHANGE.
- Configure partition-handling when-split=DENY_READ_WRITES on consistency-critical caches so minority partitions cannot serve stale state.
