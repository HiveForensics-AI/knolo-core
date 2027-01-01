---
name: hitless-reloads-and-runtime-drain
description: Reload HAProxy configurations at peak RPS with zero TCP SYN drops.
---
# Hitless Listener FD Transfer & Graceful Backend Draining

## Operational Guidance
- Configure stats socket expose-fd listeners and pass -x on reload (handled cleanly by master-worker systemd unit) so HAProxy transfers listening sockets without dropping queued connections.
- Drain backends via Runtime API (set server bk/srv state drain) before rolling application deployments.
