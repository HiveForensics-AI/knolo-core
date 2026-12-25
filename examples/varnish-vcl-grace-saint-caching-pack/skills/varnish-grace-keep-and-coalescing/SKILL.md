---
name: varnish-grace-keep-and-coalescing
description: Keep sites fast during origin slowdowns by configuring Varnish beresp.grace, beresp.keep, and request coalescing.
---
# Varnish VCL Grace Mode & Request Coalescing

## Origin Shielding
- Configure `varnish` with short `beresp.ttl` (e.g. 60s) paired with long `beresp.grace` (e.g. 6h) so expired hot objects are served immediately from cache while a single background fetch refreshes the origin.
- Set `beresp.keep` to enable conditional `If-None-Match` / `If-Modified-Since` revalidation (`304 Not Modified`) even after grace expires.
- Cap grace duration in `vcl_hit` when the backend is healthy (`obj.ttl + 10s > 0s`) while allowing full grace when `!std.healthy(req.backend_hint)`.
