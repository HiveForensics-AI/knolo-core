---
name: container-ram-and-generational-zgc
description: Deliver sub-millisecond GC pauses without breaching Kubernetes memory limits.
---
# Container MaxRAMPercentage Sizing & Generational ZGC Tuning

## Operational Guidance
- Use -XX:MaxRAMPercentage=70.0 (leaving headroom for Metaspace, CodeCache, DirectByteBuffers, and thread stacks) plus -XX:+ExitOnOutOfMemoryError so Kubernetes restarts broken JVMs cleanly.
- Evaluate Generational ZGC (-XX:+UseZGC -XX:+ZGenerational on Java 21+) for latency-critical APIs requiring sub-millisecond pause times, or G1GC with MaxGCPauseMillis for throughput-heavy batch services.
