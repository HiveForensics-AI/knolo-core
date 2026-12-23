# Container-Aware Heap Sizing and Off-Heap Memory Budgets

A JVM process consumes FAR more resident RAM (RSS) than `-Xmx` alone. Setting `-Xmx` to 95% of a container's `memory.max` guarantees Linux cgroup `OOMKilled (exit 137)` before the JVM ever throws `OutOfMemoryError`!

## Accounting for non-heap JVM memory

- Total JVM RSS = **Java Heap (`-Xmx`)** + **Metaspace** (`-XX:MaxMetaspaceSize`) + **CodeCache** (`-XX:ReservedCodeCacheSize`, ~240 MB default) + **Thread stacks** (`num_threads * -Xss`, default 1 MB each!) + **Direct ByteBuffers** (`-XX:MaxDirectMemorySize`, heavily used by Netty/gRPC/Kafka) + **GC native data structures & glibc/jemalloc arena fragmentation**.
- In containers, set `-XX:MaxRAMPercentage=65.0` to `75.0` (leaving 25%–35% of container RAM for off-heap + OS/native overhead) AND set `-XX:InitialRAMPercentage` equal to `MaxRAMPercentage` (or `-Xms == -Xmx`) on steady-state servers to avoid runtime heap-expansion pauses and memory-commit surprises.
- Always cap `-XX:MaxDirectMemorySize` and `-XX:MaxMetaspaceSize` explicitly and enable `-XX:+ExitOnOutOfMemoryError` (or `-XX:+HeapDumpOnOutOfMemoryError` to an attached volume) so a wedged OOM pod restarts cleanly instead of limping along failing health checks!
