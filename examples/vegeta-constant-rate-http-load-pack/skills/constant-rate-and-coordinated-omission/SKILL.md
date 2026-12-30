---
name: constant-rate-and-coordinated-omission
description: Run Vegeta at explicit fixed arrival rates (-rate) with realistic worker pools to expose queueing latency.
---
# Constant Arrival-Rate Testing Without Coordinated Omission

## Operational Guidance
- Drive API benchmarks with explicit fixed -rate (for example -rate=500/s -duration=5m) and sufficient -max-workers so Vegeta exposes true server queueing delays instead of slowing down when the system stalls.
- Always run a brief warm-up attack before recording metrics so JIT compilers, TLS session caches, and database connection pools reach steady state first.
