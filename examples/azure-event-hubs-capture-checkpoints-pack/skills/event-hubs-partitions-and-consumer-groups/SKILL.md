---
name: event-hubs-partitions-and-consumer-groups
description: Scale Azure Event Hubs smoothly by choosing partition counts up front, assigning one Consumer Group per downstream app, and avoiding hot partition keys.
---
# Azure Event Hubs Partitions & Consumer Groups

## Topology Rules
- Size `event-hubs` partition count deliberately at creation (remember Standard tier partition count is **immutable** once created, and each partition caps at ~1 MB/s or 1,000 events/s ingress; Premium/Dedicated allow increases only with careful ordering tradeoffs).
- Create a **dedicated Consumer Group** for every independent downstream application—never share `$Default` across two different services, because competing readers steal partition ownership leases and fight over checkpoints.
- Omit `PartitionKey` (letting Event Hubs round-robin evenly across partitions) unless strict per-entity ordering is mandatory; when ordering is needed, pick a high-cardinality key (`deviceId`, `accountId`).
