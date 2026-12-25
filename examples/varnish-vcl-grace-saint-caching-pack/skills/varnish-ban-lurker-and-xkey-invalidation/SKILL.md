---
name: varnish-ban-lurker-and-xkey-invalidation
description: Avoid Varnish ban list memory growth by writing lurker-friendly ban expressions and preferring xkey surrogate invalidation.
---
# Ban Lurker Hygiene & Surrogate-Key Purging

## Cache Invalidation
- Copy `req.http.host` and `req.url` onto `beresp.http.x-host` / `beresp.http.x-url` in `vcl_backend_response` and ban against `obj.http.*` so the Varnish ban lurker thread can garbage-collect completed bans asynchronously.
- Strip internal `x-host`/`x-url`/`xkey` headers in `vcl_deliver` before sending responses to clients.
- Monitor `MAIN.bans` and `MAIN.n_lru_nuked` in `varnishstat`; prefer `xkey.softpurge()` for tag-based invalidation with grace.
