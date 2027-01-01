---
name: upstream-keepalive-and-buffer-tuning
description: Eliminate ephemeral port exhaustion and protect app workers from slow mobile clients.
---
# Upstream Keepalive Pools & Slow-Client Buffer Isolation

## Operational Guidance
- Always pair NGINX upstream keepalive 64+ with proxy_http_version 1.1 and empty proxy_set_header Connection so requests reuse backend TCP sockets instead of exhausting TIME_WAIT ports.
- Keep proxy_buffering on for normal JSON/HTML APIs (turning it off selectively for SSE/streaming) so slow clients do not pin upstream workers.
