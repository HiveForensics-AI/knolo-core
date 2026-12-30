---
name: qos-classes-and-oom-safety-margins
description: Translate Goldilocks Burstable and Guaranteed recommendations into OOM-safe CPU/memory specs.
---
# QoS Class Calibration & OOM-Safe Memory Margins

## Operational Guidance
- Prefer Goldilocks Burstable guidance for stateless HTTP APIs (setting CPU requests near Target without tight CPU limits that cause CFS throttling, while setting memory limits with 20-30% headroom above UpperBound).
- Use Guaranteed QoS (requests == limits) for latency-critical stateful services and databases so Linux OOM-killer prioritizes evicting BestEffort/Burstable pods first under node memory pressure.
