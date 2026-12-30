---
name: redis-adapter-and-stateless-pod-scaling
description: Scale Soketi horizontally over Redis/NATS adapters with sticky-free WebSocket ingress and graceful drain.
---
# Multi-Node Redis Adapter Scaling & Clean WebSocket Draining

## Operational Guidance
- Configure Soketi ADAPTER_DRIVER=redis (or cluster/nats) across horizontally scaled pods behind an L7 WebSocket-aware load balancer with long idle read/send timeouts (>= 120s) so persistent connections never drop prematurely.
- Pair Kubernetes terminationGracePeriodSeconds with Soketi closing grace periods so rolling upgrades notify clients cleanly and avoid synchronized reconnect spikes.
