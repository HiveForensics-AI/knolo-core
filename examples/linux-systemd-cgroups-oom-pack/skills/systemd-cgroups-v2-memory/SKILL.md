---
name: systemd-cgroups-v2-memory
description: Configuring systemd MemoryHighThrottle and MemoryMax ceilings with Pressure Stall Information (PSI) alerts on cgroups v2.
---

# Linux cgroups v2 MemoryHighThrottle, MemoryMax & PSI Stall Alerts

## Graceful Memory Containment
- Set both MemoryHigh (soft throttling ceiling, e.g. 80%) and MemoryMax (hard OOM boundary) on systemd slices so runaway services hit MemoryHighThrottle reclaim pressure and alert operators before triggering abrupt OOMKills.
- Monitor /proc/pressure/{cpu,memory,io} (PSI some/full avg10/avg60) alongside memory.events (high, max, oom_kill) to detect memory thrashing early.
- Set OOMPolicy=kill for multi-process worker units when partial survival of orphaned children would leave corrupt state.
