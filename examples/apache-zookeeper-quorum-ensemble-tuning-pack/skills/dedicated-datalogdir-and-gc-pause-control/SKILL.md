---
name: dedicated-datalogdir-and-gc-pause-control
description: Isolate ZooKeeper dataLogDir onto dedicated low-latency disks and prevent JVM GC pauses from breaking sessions.
---
# Dedicated dataLogDir I/O Isolation & JVM GC Pause Control

## Operational Guidance
- Place dataLogDir (sequential fsync transaction logs) on a dedicated NVMe/SSD volume separate from dataDir snapshots and OS swap (vm.swappiness=1), because fsync latency spikes directly stall Zab leader commits.
- Size the JVM heap modestly (typically 4-8 GB, matching znode working set) with G1GC and explicit MaxGCPauseMillis so long stop-the-world pauses do not expire ephemeral client sessions.
