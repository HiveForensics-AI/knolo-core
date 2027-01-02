---
name: cgroup-v2-memory-and-oom-killer
description: Investigate exit 137 with cgroup v2 memory events, allocation pressure and runtime headroom.
---

# Attribute a memory failure before changing heap limits

An exit code of 137 is consistent with SIGKILL under the common 128 plus signal convention. It can follow a grace deadline, an operator action or an OOM kill. A process can also explicitly exit with that status. Preserve the terminated instance's identity, time and reason before a restart replaces the evidence.

## Locate the budget

Resolve the target process's unified entry in `/proc/PID/cgroup` against the cgroup2 mount and root in `/proc/PID/mountinfo` from a consistent namespace. A container can see its own cgroup as `/`. An observer on the node may see the full hierarchy. Check the container and all visible ancestors. An unlimited leaf can still hit a Pod or service limit.

- `memory.current` counts charged memory for a cgroup and its descendants. Sample it over time. A post-kill reading can be small because the victim has already released memory.
- `memory.high` induces reclaim and throttling when exceeded. Crossing it can raise latency while requests still succeed. It does not itself invoke the OOM killer.
- `memory.max` is the hard memory boundary. If reclaim cannot make space, the kernel can invoke a cgroup OOM kill. Temporary overshoot is possible. Some allocation paths can fail without a kill. Check `memory.swap.current` and `memory.swap.max` separately when swap is available.

## Read the counter deltas

Compare two snapshots for the same cgroup lifetime. In `memory.events`, `high` counts high-boundary throttling and direct reclaim, `max` counts attempts to cross the hard boundary and `oom` records allocation pressure at the limit when an allocation was about to fail. An `oom` increment can occur without a victim. The `oom_kill` counter counts member processes killed by any OOM killer, including a global one. It does not identify which process died or which boundary triggered the action.

Events normally include descendants. Compare `memory.events.local` where available and inspect the limiting ancestor. A parent counter can reflect another child. Match the kernel's victim PID, constraint and cgroup to the runtime event. An OOM victim can be a worker while PID 1 survives. Check `memory.oom.group` when several processes disappear together.

## Split the charge

Read `memory.stat` by field name. Rising `anon` can indicate heaps, stacks or anonymous mappings. The `file` field includes page cache and shared memory such as tmpfs. Inspect `shmem` within that total and the dirty and writeback fields before estimating reclaimable space. Adding all the fields double counts overlapping categories. Per-process anonymous RSS excludes other members and kernel charges. Summing RSS can count shared pages repeatedly.

A large clean file cache may shrink under pressure. A growing tmpfs scratch volume competes with the heap. Compare steady load, a burst, and an idle interval after collection. If anonymous usage stays high, compare live allocations and allocator retention. If file usage tracks uploads, bound staging bytes and concurrency first.

## Budget runtime memory explicitly

For a 1024 MiB limit, suppose peak costs outside the selected runtime control total 260 MiB and a burst reserve needs 124 MiB. That leaves 640 MiB for the controlled portion. Recompute the outside costs for each runtime and count every process sharing the budget.

- Go 1.19+ `GOMEMLIMIT` is a soft target for runtime-managed memory. Native allocations and application mappings can sit outside it. A very low target can increase GC work and still be exceeded.
- Node `--max-old-space-size` sets V8 old space in MiB. Budget young space, native buffers, other isolates and thread stacks separately.
- HotSpot `-XX:MaxRAMPercentage` influences maximum heap sizing from the JVM's view of available memory. Verify effective heap flags and container awareness, especially with an explicit `-Xmx`. Reserve space for direct buffers, metaspace, code cache, stacks and native libraries.

Consult [cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html), [Go memory limits](https://go.dev/doc/gc-guide#Memory_limit), [Node CLI options](https://nodejs.org/api/cli.html) and [Java options](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html).

See the [incident runbook](knowledge/exit-137.md).

When using this guidance, cite the pinned state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven. Include the observations that support the diagnosis.
