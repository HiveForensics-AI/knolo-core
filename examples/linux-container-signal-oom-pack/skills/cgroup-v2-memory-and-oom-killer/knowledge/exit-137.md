# Exit 137 triage

Start with the terminated container ID and the incident window. Save its last termination reason, signal, timestamps, previous logs and deletion events. In a restart loop, capture counters continuously. A new instance's empty counters cannot clear the old instance.

From the confirmed cgroup directory, collect two timed samples and repeat at the parent if visible.

```sh
date -u
cat memory.current memory.high memory.max
cat memory.events
if test -r memory.events.local; then cat memory.events.local; fi
grep -E '^(anon|file|shmem|file_dirty|file_writeback|kernel|sock) ' memory.stat
```

- If `high` rises with stalled requests and `oom_kill` stays flat, investigate reclaim latency. Compare memory pressure stalls and file writeback with the slow window.
- If `oom_kill` rises, correlate the victim with kernel and runtime records. A local `oom` increase at a finite parent plus matching kernel evidence supports a shared budget failure. A global kill requires checking node pressure and other workloads.
- If rollout events show a forced stop at the grace deadline and the old cgroup has no kill delta, trace signal delivery and drain timing. If the old counters are missing, keep attribution open.

For example, a 400 MiB increase in `file` with a 390 MiB increase in `shmem` during an upload points toward memory-backed staging. Counting that as 790 MiB or shrinking the old-generation heap immediately can misdirect the fix. Inspect the volume type and cap concurrent staging. Replay the burst and require bounded usage, stable tail latency and no new kills.
