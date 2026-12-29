# Choosing Between G1GC and Generational ZGC (Java 21+)

Modern OpenJDK ships two premier production collectors: **G1GC** (default) and **Generational ZGC** (`-XX:+UseZGC -XX:+ZGenerational` on Java 21; Generational ZGC became the sole ZGC mode on Java 23/24+). Choosing the right collector eliminates 90% of manual flag tweaking.

## Clear decision boundaries

- **Choose G1GC** (default) when:
  - Target p99 pause budgets of `20ms`–`200ms` are acceptable (`-XX:MaxGCPauseMillis=100`).
  - Maximum raw throughput and tight container RAM budgets (small heaps `< 2–4 GiB`) matter most.
- **Choose Generational ZGC** when:
  - Sub-millisecond GC pauses (`< 1ms` p99.9) are required for latency-critical APIs, gateways, trading systems, or large heaps (`8 GiB`–`512 GiB+`) where G1 evacuation pauses spike.
  - You have sufficient CPU and RAM headroom (~15%–30% extra heap headroom over live set + concurrent GC CPU threads) so ZGC can reclaim memory concurrently faster than application threads allocate!
- Never blindly copy legacy Java 8 CMS/ParNew tuning flags (`-XX:NewRatio`, `-XX:SurvivorRatio`, `-XX:+UseConcMarkSweepGC`) onto G1GC or ZGC — manual young-gen sizing actively breaks G1's pause-time prediction model!
