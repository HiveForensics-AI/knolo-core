# Compare quota windows

Locate the service's actual cgroup v2 directory and run the following there. Repeat at visible parents. Keep the container ID, resource settings and workload rate with each sample.

```sh
cat cpu.max
cat cpu.stat
sleep 10
cat cpu.stat
```

Suppose ten seconds produced deltas of 4,600,000 `usage_usec`, 100 `nr_periods`, 64 `nr_throttled` and 2,100,000 `throttled_usec`. With a 0.5 CPU allowance the service averaged 0.46 CPU, or 92 percent of its budget. Throttling appeared frequently even though the average was below the ceiling. The last counter cannot be converted directly into request latency.

1. Align a fine-grained request histogram and queue depth with counter deltas. If the leaf shows no throttling, check parent limits and CPU pressure. Also compare lock waits, I/O stalls and GC time.
2. Repeat a fixed-rate burst on a canary with fewer runnable compute workers. Hold limits, payloads, replicas and client retries constant. Compare admitted requests, completed work, timeout rate and p99 with the original.
3. Test a quota change separately. If only the higher quota recovers throughput, calculate CPU per completed request and size for peak arrival rate. If the queue grows despite fewer throttle events, restore the previous settings and locate the remaining bottleneck.
