---
name: checkpoint-offset-sync-and-consumer-failover
description: Enable MirrorCheckpointConnector offset translation and sync.group.offsets.enabled for clean DR failover.
---
# Consumer-Group Offset Translation & Tested DR Failover

## Operational Guidance
- Run MirrorSourceConnector, MirrorCheckpointConnector, and MirrorHeartbeatConnector together with sync.group.offsets.enabled=true and sensible emit.checkpoints.interval.seconds (e.g. 10-30s) so consumer groups resume near their exact last offset on the DR cluster.
- Remember that Kafka offset translation is approximate during active writes; ensure downstream consumers are idempotent on business event IDs so a small post-failover replay causes zero duplicate side effects.
