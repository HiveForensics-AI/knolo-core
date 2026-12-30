---
name: raft-disk-fsync-and-election-timeouts
description: Isolate Dqlite Raft segment storage on low-latency SSDs and tune snapshot thresholds against disk stalls.
---
# Low-Latency Raft Segment Storage & Election Stability

## Operational Guidance
- Store Dqlite Raft log segments and SQLite snapshots on dedicated local SSD/NVMe storage rather than high-latency shared network filesystems, because slow fsync stalls trigger spurious leader elections.
- Tune snapshot threshold and trailing log counts conservatively so recovering standby nodes catch up swiftly without exhausting memory during large burst transactions.
