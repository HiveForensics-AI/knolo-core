---
name: egress-worker-isolation-and-drain
description: Isolate CPU-heavy LiveKit Egress/Ingress workers from SFU nodes and drain media pods gracefully on upgrades.
---
# Egress Worker Isolation & Graceful Media Node Draining

## Operational Guidance
- Deploy LiveKit Egress (composite room recording/RTMP) and Ingress workers onto dedicated autoscaled CPU pools separate from SFU media nodes so Chromium/FFmpeg encoding spikes never induce audio jitter in live rooms.
- Use LiveKit graceful shutdown (waiting for active rooms to empty or migrate cleanly during node drain) and alert on livekit_packet_loss_rate and livekit_node_cpu_load.
