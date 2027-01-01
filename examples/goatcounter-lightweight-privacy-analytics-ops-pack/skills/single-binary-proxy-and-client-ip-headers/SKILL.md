---
name: single-binary-proxy-and-client-ip-headers
description: Deploy GoatCounter cleanly behind Nginx/Caddy while preserving accurate country/bot filtering.
---
# Reverse Proxy X-Forwarded-For & Privacy Hashing

## Operational Guidance
- Run goatcounter serve -listen 127.0.0.1:8081 -tls proxy behind Nginx/Caddy passing real client IP headers while GoatCounter computes daily rotating salted hashes without storing PII or cookies.
- Enable Content-Security-Policy connect-src allowlisting for your custom analytics subdomain (e.g., stats.example.com) so browsers deliver count beacons cleanly.
