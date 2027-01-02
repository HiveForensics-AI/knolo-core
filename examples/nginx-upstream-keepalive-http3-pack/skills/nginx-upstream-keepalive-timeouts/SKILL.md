---
name: nginx-upstream-keepalive-timeouts
description: Preventing ephemeral port exhaustion via UpstreamKeepalivePool, proxy_http_version 1.1, and aligned upstream idle timeouts.
---

# NGINX UpstreamKeepalivePool, HTTP/1.1 Connection Reuse & Timeouts

## Connection Pool Correctness
- Configuring keepalive N in an upstream block is ineffective unless every proxy_pass also sets proxy_http_version 1.1 and proxy_set_header Connection ""; otherwise NGINX closes every upstream TCP socket and hits TIME_WAIT port exhaustion.
- Keep NGINX keepalive_timeout strictly shorter than the backend server idle timeout (e.g., 55s vs 65s) so UpstreamKeepalivePool never reuses a half-closed socket and triggers 502 Bad Gateway races.
- Set explicit proxy_connect_timeout, proxy_read_timeout, and proxy_next_upstream_tries so hung backends fail over predictably.
