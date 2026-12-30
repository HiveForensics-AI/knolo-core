---
name: client-queue-limits-and-graceful-rollouts
description: Set Centrifugo client_queue_max_size, ping/pong timeouts, and staggered rolling restarts to avoid reconnect storms.
---
# Slow-Consumer Queue Caps & Reconnect-Storm Prevention

## Operational Guidance
- Configure conservative client_queue_max_size (for example 1-2 MB) so slow mobile clients on lossy LTE links disconnect and recover cleanly via history instead of bloating Centrifugo node RSS.
- Roll out Centrifugo Deployment updates slowly (maxUnavailable: 1 with staggered drain delays) and enforce jittered exponential backoff in client SDKs so a node restart never triggers a thundering-herd auth storm.
