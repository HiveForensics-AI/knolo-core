---
name: cpu-throttling-and-cfs-quotas
description: Relate cgroup v2 CPU quota exhaustion to request tails and tune worker parallelism with measured deltas.
---

# Diagnose periodic CPU stalls

Use this when a service has spare node CPU and intermittent latency near a scheduling period. The Linux fair scheduler can enforce a cgroup bandwidth budget even on an otherwise idle node.

## Translate the quota

In cgroup v2 `cpu.max`, the first field is the aggregate quota and the second is the period, both in microseconds. `max 100000` removes the local quota. An ancestor can still throttle the workload. `cpu.weight` changes relative competition for CPU. The effective cpuset restricts where tasks run. Neither provides more quota.

For `50000 100000`, the sustained allowance is 0.5 CPU. Four runnable threads on four available cores can in principle spend 50 ms of CPU in about 12.5 ms of wall time. A request arriving just afterward can wait much of the remaining 87.5 ms. That is a simplified budget calculation. Scheduling slices, carryover, burst settings, contention and the actual start phase change individual waits.

Inspect `cpu.max.burst` if present. Record `cpuset.cpus.effective` and ancestor quotas. A child may have unused local budget while a busy sibling consumes their common parent's budget.

## Read a window instead of a lifetime total

For the same cgroup, subtract successive `cpu.stat` snapshots. Divide the change in `usage_usec` by elapsed wall microseconds to get mean CPUs consumed. Compare `nr_throttled` with `nr_periods` over that window when the denominator is positive. The ratio describes how frequently enforcement occurred. It cannot tell how many requests stalled.

`throttled_usec` accumulates throttled time and may aggregate delays across CPU run queues. Dividing it by wall time can exceed one. Avoid interpreting it as a percent of requests lost. Correlate short time windows with queue depth, event-loop delay, GC pauses, pressure stalls and p99 latency. Negative deltas suggest a different cgroup lifetime or a counter reset.

## Choose a concurrency control

- In Node, a single JavaScript event loop can share its budget with libuv jobs, worker threads, V8 collection and other processes. Adding workers may delay the event loop even when each job finishes faster.
- In Go, inspect the effective `GOMAXPROCS` and the runtime version. Defaults can depend on the visible quota and compatibility settings. Bound CPU-heavy jobs separately from I/O concurrency. A single runnable thread can exhaust a fractional quota.
- In a JVM, inspect the available processor count, GC workers, common pool and application executors. Container awareness still permits several pools to become runnable together.

Prefer a bounded queue with explicit overload behavior to a growing backlog. Test a smaller CPU worker pool first. If sustained demand exceeds budget, compare a larger quota or more replicas under the same offered load. Review requests and node capacity before increasing limits. Check throughput as well as p99 so rejected traffic cannot masquerade as a latency improvement.

References include [CPU bandwidth control](https://docs.kernel.org/scheduler/sched-bwc.html) and [cgroup v2 CPU controls](https://docs.kernel.org/admin-guide/cgroup-v2.html).

See the [incident runbook](knowledge/quota-window.md).

When using this guidance, cite the pinned state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven. Include the observations that support the diagnosis.
