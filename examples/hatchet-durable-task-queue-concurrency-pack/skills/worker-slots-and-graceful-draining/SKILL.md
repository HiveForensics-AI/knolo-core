---
name: worker-slots-and-graceful-draining
description: Size Hatchet worker slots by workload type and drain active runs cleanly on SIGTERM during deploys.
---
# Worker Slot Sizing, Queue Labels & Graceful SIGTERM Drain

## Operational Guidance
- Isolate CPU/GPU-heavy jobs from fast I/O webhooks using dedicated worker labels (affinity) and conservative slots counts matching container memory/CPU limits so heavy tasks never OOM co-located workers.
- Configure Kubernetes terminationGracePeriodSeconds longer than your longest step executionTimeout so workers receiving SIGTERM stop claiming new runs and finish in-flight steps cleanly without triggering duplicate retries.
