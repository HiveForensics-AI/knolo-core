---
name: open-vs-closed-workload-modeling
description: Model public APIs with Gatling open injection profiles (constantUsersPerSec) to prevent coordinated omission.
---
# Open vs. Closed Injection Models in Gatling

## Operational Guidance
- Choose open workload injection (rampUsersPerSec, constantUsersPerSec) for public web/API endpoints where new user arrivals do not pause when the backend slows down, reserving closed models (constantConcurrentUsers) strictly for fixed-slot queues.
- Pair open models with maxDuration(...) and bounded throttle only when explicitly testing steady-state ceilings, and always include a 60-second warmup phase before recording steady-state SLA percentiles.
