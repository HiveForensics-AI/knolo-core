---
name: loopback-binding-and-tube-isolation
description: Protect Beanstalkd unauthenticated protocol and isolate slow queues from latency-sensitive jobs.
---
# Private Network Isolation & Per-Priority Tube Hygiene

## Operational Guidance
- Because Beanstalkd has no built-in auth or TLS, bind strictly to 127.0.0.1 (-l 127.0.0.1) or an isolated mTLS/WireGuard tunnel and block TCP/11300 on public interfaces.
- Split latency-critical notifications from heavy batch jobs into separate tubes with dedicated worker pools.
