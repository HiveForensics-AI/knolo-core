---
name: active-replica-conflict-resolution-and-fencing
description: Design KeyDB active-replica multi-master topologies for idempotent/LWW workloads and monitor replication offsets.
---
# Active-Replica Multi-Master Tradeoffs & Split-Brain Safety

## Operational Guidance
- Enable active-replica yes + multi-master yes with synchronized NTP clocks and understand that concurrent writes to the same key resolve via last-write-wins timestamp semantics, making active-replica ideal for sessions/caches rather than strict financial counters.
- Configure requirepass + masterauth + TLS replication across zones and monitor master_link_status and repl_backlog_size so transient cross-AZ drops recover via partial resync instead of full RDB transfer.
