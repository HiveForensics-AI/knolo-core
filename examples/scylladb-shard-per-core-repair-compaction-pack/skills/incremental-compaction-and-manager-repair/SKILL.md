---
name: incremental-compaction-and-manager-repair
description: Keep read amplification bounded and prevent tombstone resurrection.
---
# ICS Compaction Strategy & Automated Token-Range Repairs

## Operational Guidance
- Use Incremental Compaction Strategy (ICS) for mixed read/write workloads to hold disk space overhead low without the 50% reserve penalty of STCS.
- Schedule Scylla Manager repair tasks well within gc_grace_seconds (default 10 days) and alert immediately on stalled repair progress.
