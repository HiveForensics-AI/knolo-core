# cgroup v2 `cpu.max` Throttling vs `cpu.weight`

Setting hard CPU limits (`cpu.max` / Kubernetes `limits.cpu`) on multi-threaded runtimes (Go, JVM, Node.js, Tokio) frequently causes 100ms tail-latency stalls even when average CPU utilization is below 30%!

## How `cpu.max` quota periods create micro-stalls

- `cpu.max` specifies `<quota_us> <period_us>` (default period `100000` us = `100ms`). A container limited to `200000 100000` (2 cores) running 8 bursty worker threads burns its entire `200ms` quota in just `25ms` of wall time, after which the kernel freezes ALL threads in that cgroup for the remaining `75ms` of the period!
- Inspect `/sys/fs/cgroup/.../cpu.stat`: watch `nr_throttled` and `throttled_usec` (`throttled_usec / usage_usec`). High throttling on latency-sensitive API services indicates either:
  1. Runtime thread-pool / GC / GOMAXPROCS mismatch (ensure the runtime reads cgroup v2 `cpu.max` rather than host core count!).
  2. Overly tight hard `cpu.max` where proportional sharing (`cpu.weight` = `1..10000`, default `100`, mapped from Kubernetes `requests.cpu`) without an artificial hard cap delivers far smoother p99 latency.
