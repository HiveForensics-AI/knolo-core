---
name: oomkilled-exit-137
description: Diagnose and remediate Kubernetes OOMKilled (exit code 137) incidents under cgroup v2, working-set accounting, and JVM or Node.js heap headroom limits.
---

# OOMKilled (Exit Code 137) Triage

## Symptoms

- Container terminates with `Reason: OOMKilled` and `Exit Code: 137` (`128 + SIGKILL`).
- `kubectl describe pod` reports `Last State: Terminated` with `Reason: OOMKilled`, or the pod restarts even though application heap dashboards looked below `limits.memory`.
- Under node memory pressure, the kernel OOM killer can also send `SIGKILL` (`137`) without setting `Reason: OOMKilled` on the pod status when eviction lags behind rapid allocation spikes.

## Root Cause Mechanics

Linux enforces Kubernetes `resources.limits.memory` via cgroup v2 (`memory.max`). The kernel OOM-kills a process inside the container cgroup when `memory.current` reaches `memory.max` and reclaimable page cache cannot be freed fast enough:

- **RSS vs working set vs page cache**: `container_memory_rss` counts anonymous memory (heap, stacks, native allocations) and excludes file-backed page cache and `tmpfs` (`emptyDir: { medium: Memory }`). `container_memory_working_set_bytes` equals total cgroup usage minus `inactive_file` (`memory.stat`). Kubernetes eviction and cgroup OOM decisions track working set (`anon` + `active_file` + kernel slab + `tmpfs`), not process RSS alone.
- **cgroup v2 telemetry**: Read `/sys/fs/cgroup/memory.max`, `/sys/fs/cgroup/memory.current`, `/sys/fs/cgroup/memory.events` (`oom`, `oom_kill`, `high`), and `/sys/fs/cgroup/memory.stat` (`anon`, `file`, `shmem`, `kernel_stack`, `slab`).
- **Silent OOM diagnostics**: By default Kubernetes reads termination details from `/dev/termination-log` (`terminationMessagePath`). Setting `terminationMessagePolicy: FallbackToLogsOnError` captures the tail of stderr when the process is killed before writing a custom termination file.

## Runtime Headroom Rules

Container memory limits cover the entire process address space plus active page cache, not just the managed language heap:

- **JVM workloads**: Size the heap with `-XX:MaxRAMPercentage=65.0` to `75.0` rather than a static `-Xmx` equal to `limits.memory`. Reserve 25% to 35% headroom for Metaspace (`-XX:MaxMetaspaceSize`), DirectByteBuffers (`-XX:MaxDirectMemorySize`), JIT code cache, thread stacks (`-Xss`), and native JNI libraries. Verify cgroup awareness via `java -XshowSettings:vm -version`.
- **Node.js workloads**: Set `--max-old-space-size` to roughly 70% to 75% of `limits.memory` (for example `--max-old-space-size=1536` on a `2Gi` container). V8 off-heap `Buffer` allocations, libuv thread pools, native addons, and TLS buffers live outside the old-space limit and still count against `memory.max`.
- **Memory-backed volumes**: Any `emptyDir` with `medium: Memory` counts toward the container cgroup limit. Always set `emptyDir.sizeLimit` so temporary files cannot exhaust `memory.max`.

## Triage Commands

Confirm the last termination reason and exit code, inspect pod and cgroup OOM events, and check node events when `Reason` falls back to `Error`:

```bash
kubectl get pod <pod> -n <ns> -o jsonpath='{.status.containerStatuses[*].lastState.terminated}'
kubectl describe pod <pod> -n <ns>
kubectl get events -n <ns> --field-selector involvedObject.name=<pod> --sort-by=.lastTimestamp
```

## Remediation and Guardrails

1. Set `requests.memory` equal to `limits.memory` for stateful or latency-sensitive tiers (`Guaranteed` QoS) so overcommitted siblings do not trigger node-level OOM kills.
2. Add `terminationMessagePolicy: FallbackToLogsOnError` to container specs to preserve last-moment failure lines in `Pod.status`.
3. Separate large file I/O scratch space onto disk-backed `emptyDir` with an explicit `sizeLimit` instead of `medium: Memory`.
4. Alert when `container_memory_working_set_bytes / kube_pod_container_resource_limits{resource="memory"}` stays above `0.85` for 5 minutes rather than alerting only on `container_memory_rss`.
