# `pids.max`, Block I/O Isolation, and Unified Hierarchy Rules

Leaving PID count or disk bandwidth unbounded allows a single misbehaving container to exhaust host PID tables (`kernel.pid_max`) or saturate shared NVMe IOPS for every sibling service.

## Complementary cgroup v2 controllers

- Always set `pids.max` (for example `512`–`4096` per container depending on thread budget) and monitor `pids.current` / `pids.events` (`max` counter) to block fork bombs and runaway thread leaks before they starve the host kernel.
- For shared storage hosts, configure `io.weight` (proportional I/O bandwidth sharing under BFQ/kyber) or `io.max` (`<maj>:<min> rbps=... wbps=... riops=... wiops=...`) on heavy batch/compaction/backup cgroups so background jobs never starve database latency.
- Respect cgroup v2's **no-internal-process** rule: non-root cgroups with active child sub-cgroups listed in `cgroup.subtree_control` MUST NOT host live processes directly inside the parent node — all processes live strictly in leaf cgroups!
