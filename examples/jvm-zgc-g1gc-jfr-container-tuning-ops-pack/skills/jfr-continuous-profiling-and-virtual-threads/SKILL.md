---
name: jfr-continuous-profiling-and-virtual-threads
description: Diagnose lock contention and carrier-thread starvation in production.
---
# Low-Overhead JFR Continuous Profiling & Virtual Thread Pinning Audits

## Operational Guidance
- Run Java Flight Recorder (JFR) with <1% overhead and enable -Djdk.tracePinnedThreads=short in staging to eliminate synchronized-block carrier pinning on Java 21 virtual threads.
- Mount an emptyDir volume for -XX:HeapDumpPath only on dedicated canary/debug pods so OOM heap dumps never fill node root filesystems.
