# Fixing G1GC Humongous Allocations and ZGC Allocation Stalls

Two specific pathologies explain the vast majority of sudden 500ms–10s JVM latency cliffs in production:

## G1GC: Humongous objects and Evacuation Failure

- Any single array/object larger than **50% of one G1 region** (`G1HeapRegionSize`) is a **Humongous Allocation** placed straight into contiguous Old-Gen regions, fragmenting the heap and triggering premature concurrent cycles or full Stop-the-World (STW) `Full GC` (`To-Space Exhausted`)!
- Inspect GC logs for `Pause Young (Concurrent Start) (G1 Humongous Allocation)`: fix either by eliminating giant temporary `byte[]` / `String` buffers in application code (streaming chunks instead of buffering whole payloads) OR bumping `-XX:G1HeapRegionSize=16m` / `32m` cleanly (power of 2 from 1m to 32m).
- If concurrent marking finishes too late (`To-Space Exhausted`), lower `-XX:InitiatingHeapOccupancyPercent` slightly or raise heap size / `-XX:G1ReservePercent=15`.

## ZGC: Eliminating `Allocation Stall`

- ZGC stays sub-millisecond ONLY as long as concurrent GC threads outpace application allocation rate (`MB/sec`). If GC falls behind, application threads freeze on **`Allocation Stall`**!
- Check GC logs for `Allocation Stall`: fix by giving ZGC more heap headroom (higher `-Xmx`), adding CPU quota (`limits.cpu` throttling starves ZGC concurrent worker threads!), or cutting excessive short-lived object allocation rates in hot loops (`jfr` / `async-profiler` allocation flamegraphs).
