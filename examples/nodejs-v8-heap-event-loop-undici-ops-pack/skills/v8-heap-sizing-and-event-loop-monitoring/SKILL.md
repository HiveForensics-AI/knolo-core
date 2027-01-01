---
name: v8-heap-sizing-and-event-loop-monitoring
description: Prevent silent container OOMs and catch synchronous JSON/regex stalls.
---
# Container-Aligned V8 Heap Caps & Event-Loop Delay Histograms

## Operational Guidance
- Set NODE_OPTIONS=--max-old-space-size to ~70%-75% of container memory limit so V8 triggers garbage collection before RSS + native buffers breach cgroup limits.
- Export perf_hooks.monitorEventLoopDelay p99 metrics and alert immediately when event loop lag exceeds 50-100ms.
