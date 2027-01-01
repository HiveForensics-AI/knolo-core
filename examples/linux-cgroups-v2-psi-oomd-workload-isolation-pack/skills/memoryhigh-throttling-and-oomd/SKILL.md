---
name: memoryhigh-throttling-and-oomd
description: Prevent hosts from freezing into multi-minute disk thrashing before the kernel OOM killer triggers.
---
# MemoryHigh Soft Throttling & systemd-oomd Early Recovery

## Operational Guidance
- Set MemoryHigh (e.g., 80% of cap) below MemoryMax on systemd slices/services in cgroups v2 so leaking workers experience reclaim backpressure before hard OOM kills.
- Pair cgroups v2 with systemd-oomd (ManagedOOMMemoryPressure=kill on non-critical batch slices) while keeping sshd and critical control planes protected in system.slice.
