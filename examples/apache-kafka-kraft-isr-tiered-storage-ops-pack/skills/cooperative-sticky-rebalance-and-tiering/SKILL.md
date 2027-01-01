---
name: cooperative-sticky-rebalance-and-tiering
description: Eliminate stop-the-world consumer pauses and cap local broker disk growth.
---
# Cooperative Sticky Rebalancing & Remote Tiered Storage

## Operational Guidance
- Use CooperativeStickyAssignor (or KIP-848 consumer group protocol) with static group.instance.id on stateful consumers to avoid rolling-restart rebalance storms.
- Enable RemoteLogStorageManager tiered storage for long-retention audit topics so local NVMe only holds hot tail segments.
