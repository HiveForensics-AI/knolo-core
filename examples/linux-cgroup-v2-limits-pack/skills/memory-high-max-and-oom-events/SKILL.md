# `memory.high`, `memory.max`, Page Cache, and `memory.oom.group`

In cgroup v2, `memory.current` includes BOTH anonymous heap (`anon`) AND kernel page cache (`file`) plus kernel slab (`slab`) attributed to that cgroup — reading `memory.current` alone without checking `memory.stat` leads to false OOM alarms!

## Understanding cgroup v2 memory boundaries

- `memory.min` / `memory.low`: protects working-set memory from global reclaim while healthy.
- `memory.high`: soft throttling ceiling — when exceeded, allocating processes are slowed down and forced into direct memory reclaim BEFORE hitting a fatal OOM kill (great early warning and graceful backpressure when tuned slightly below `memory.max`, for example 85%–90% of `memory.max`).
- `memory.max`: hard limit — if reclaim cannot free enough reclaimable `inactive_file` cache (`memory.stat`), the kernel invokes the cgroup OOM killer (`memory.events` -> `oom_kill` increments) and sends uncatchable `SIGKILL` (`exit 137`)!
- Set `memory.oom.group = 1` for tightly coupled multi-process services (like a supervisor + worker pool sharing shared-memory IPC) so a single worker OOM kills the entire cgroup cleanly rather than leaving the service half-dead in a corrupted state.
- Set `memory.swap.max = 0` for latency-sensitive services so memory pressure fails fast rather than thrashing to disk swap!
