---
name: multi-worker-threading-and-pool-caps
description: Scale Odyssey workers across CPU cores with explicit pool_size, client_max, and pool_cancel settings.
---
# Multi-Threaded Worker Scaling & Client Connection Ceilings

## Operational Guidance
- Set Odyssey workers equal to allocated container CPU cores (unlike single-threaded PgBouncer) so TLS handshakes and tens of thousands of concurrent client sockets scale linearly without hitting a 100% single-core bottleneck.
- Configure explicit client_max globally and pool_size per database/user route alongside pool_cancel=yes and pool_rollback=yes so aborted clients clean up server sessions cleanly before returning them to the pool.
