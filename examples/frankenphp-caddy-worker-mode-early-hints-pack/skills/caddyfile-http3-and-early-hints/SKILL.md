---
name: caddyfile-http3-and-early-hints
description: Serve PHP apps over HTTP/3 QUIC with automatic ACME certificates and preload Early Hints.
---
# Caddyfile Automatic HTTPS, HTTP/3 & 103 Early Hints

## Operational Guidance
- Enable global frankenphp directive and php_server in Caddyfile, opening UDP/443 alongside TCP/443 so browsers negotiate HTTP/3 cleanly.
- Emit 103 Early Hints headers for critical CSS/JS assets only on cacheable HTML routes and verify CDN compatibility before enabling globally.
