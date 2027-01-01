---
name: mruby-handlers-and-reproxy-headers
description: Apply lightweight edge header rewrites, auth checks, and rate guards via embedded mruby.
---
# Safe mruby Request Filters & Upstream Reverse Proxying

## Operational Guidance
- Keep H2O mruby handlers allocation-light and free of blocking network I/O, using H2O built-in proxy.reverse.url and http_request async primitives when calling auth backends.
- Configure proxy.timeout.io, proxy.timeout.keepalive, and proxy.preserve-host explicitly per upstream cluster.
