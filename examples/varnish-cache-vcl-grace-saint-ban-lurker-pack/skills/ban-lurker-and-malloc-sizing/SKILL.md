---
name: ban-lurker-and-malloc-sizing
description: Purge tagged objects efficiently without growing ban lists unbounded.
---
# Ban-Lurker Friendly Invalidation & Memory Sizing

## Operational Guidance
- Copy req.url and req.http.host into beresp.http.x-url / x-host on fetch (removing them in vcl_deliver) so Varnish ban lurker can purge matching objects asynchronously in the background.
- Size -s malloc strictly below host RAM minus OS/thread workspace overhead and monitor MAIN.n_lru_nuked for cache undersizing.
