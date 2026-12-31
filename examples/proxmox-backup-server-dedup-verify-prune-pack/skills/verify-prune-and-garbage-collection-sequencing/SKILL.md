---
name: verify-prune-and-garbage-collection-sequencing
description: Schedule PBS verify, prune, and garbage-collection jobs on SSD-backed datastores without I/O contention.
---
# Verify, Prune & Garbage Collection Scheduling Hygiene

## Operational Guidance
- Run verify jobs regularly with ignore-verified=true and out-of-date-after=30 days to detect silent bit-rot across chunk files before a restore is needed.
- Sequence prune jobs ahead of garbage collection (GC) and understand PBS's 24-hour + 5-minute chunk-atime cutoff so newly unreferenced chunks are reclaimed cleanly on the next GC cycle.
