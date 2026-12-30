---
name: worker-process-scaling-and-waxctl
description: Scale Bytewax across processes/pods (-p / -w) with Kafka consumer isolation and Prometheus metrics.
---
# Multi-Process Scaling, GIL Avoidance & Sink Idempotency

## Operational Guidance
- Prefer multiple Bytewax processes (-p or Kubernetes StatefulSet pods with waxctl) over pure in-process threads whenever Python operators run CPU-heavy parsing or ML inference so the Python GIL never throttles throughput.
- Design external sinks (databases, webhooks, vector stores) to be idempotent on event key + window end timestamp, because Bytewax recovery replays epochs from the last committed snapshot with at-least-once semantics.
