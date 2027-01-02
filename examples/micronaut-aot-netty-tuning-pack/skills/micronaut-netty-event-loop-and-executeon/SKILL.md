---
name: micronaut-netty-event-loop-and-executeon
description: Eliminate severe tail-latency stalls in Micronaut Netty servers by offloading all blocking JDBC and synchronous HTTP calls via @ExecuteOn(TaskExecutors.BLOCKING).
---
# Micronaut Netty Event-Loop Isolation

## Concurrency Invariants
- Remember `micronaut` HTTP controllers execute directly on Netty event-loop threads by default—any blocking JDBC, JPA, file I/O, or synchronous `BlockingHttpClient` call on an event-loop thread stalls concurrent requests across the server.
- Annotate every blocking controller/service explicitly with `@ExecuteOn(TaskExecutors.BLOCKING)` (or `TaskExecutors.VIRTUAL` on Java 21+ with virtual threads enabled) and verify blocking pool sizing under load.
- Never call `.block()` or `toBlocking()` inside reactive `Mono`/`Flux` operators running on event-loop threads.
