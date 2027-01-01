---
name: undici-pooling-and-graceful-shutdown
description: Eliminate 502 Bad Gateway races behind ALB/NGINX load balancers.
---
# Undici Keepalive Connection Pools & HTTP KeepAlive Timeout Sync

## Operational Guidance
- Configure Undici Agent/Pool timeouts and connection limits explicitly and always set Node server.keepAliveTimeout slightly higher than upstream ALB/NGINX idle timeouts to eliminate half-closed socket 502s.
- Generate on-demand --heapsnapshot-signal or diagnostic reports inside isolated canary pods rather than running blocking heap dumps on live primary traffic.
