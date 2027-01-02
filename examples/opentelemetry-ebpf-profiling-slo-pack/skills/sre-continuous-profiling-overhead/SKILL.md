---
name: sre-continuous-profiling-overhead
description: Running <= 1% overhead eBPF/pprof continuous profiling in production and comparing release flamegraphs.
---

# Low-Overhead Continuous CPU/Memory Profiling & Flamegraph Diffs

## Always-On Root-Cause Visibility
- Run continuous sampling profilers (eBPF perf_event, Go pprof, async-profiler, Pyroscope/Parca) at 19-99 Hz (< 1% CPU overhead) across production pods so transient tail-latency regressions and allocation leaks are captured without waiting to reproduce them.
- Diff canary vs baseline flamegraphs automatically during rollouts to catch serialization, lock-contention, or GC regressions before 100% traffic cutover.
