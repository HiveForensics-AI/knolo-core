---
name: master-ram-sizing-and-metalogger-backups
description: Protect MooseFS in-memory metadata tables with redundant Metaloggers and clean shutdown discipline.
---
# Master RAM Sizing, Metalogger & Metadata Recovery

## Operational Guidance
- Budget roughly 300-400 bytes of Master RAM per file/chunk object plus generous headroom for hourly metadata fork/dump snapshots (metadata.mfs.back).
- Run at least two off-box mfsmetalogger instances on separate hosts and test mfsmetarestore recovery drills into an isolated VM.
