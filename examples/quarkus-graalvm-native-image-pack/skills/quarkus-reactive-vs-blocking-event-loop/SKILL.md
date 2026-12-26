---
name: quarkus-reactive-vs-blocking-event-loop
description: Avoid Vert.x BlockedThreadChecker warnings and latency stalls in Quarkus by routing blocking JDBC/HTTP calls onto worker or virtual threads.
---
# Event-Loop & Virtual-Thread Discipline

## Concurrency Hygiene
- Never run blocking JDBC, `Thread.sleep`, or synchronous file I/O on a Vert.x event-loop thread (`io.vertx.core.impl.BlockedThreadChecker`); annotate blocking JAX-RS/REST endpoints with `@Blocking` or `@RunOnVirtualThread` (Java 21+, ensuring no synchronized pinning).
- Use Quarkus extensions (`quarkus-rest`, `quarkus-hibernate-orm`, `quarkus-redis-client`) rather than raw unmanaged libraries so build-time bytecode recording eliminates runtime classpath scanning.
- Configure explicit `quarkus.datasource.jdbc.max-size` and `acquisition-timeout` aligned with database limits.
