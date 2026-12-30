---
name: script-proxying-and-csp-headers
description: Serve Umami/Plausible tracker scripts from your own origin with immutable cache headers and strict CSP.
---
# First-Party Tracker Script Caching & Clean CSP Headers

## Operational Guidance
- Reverse-proxy the Umami tracker script (/script.js -> /stats/js/script.js) and collection endpoint behind your own CDN with aggressive edge caching on the static JS asset and zero caching on POST /api/send.
- Restrict Umami ALLOWED_ORIGINS / Plausible site domains and add explicit script-src/connect-src Content-Security-Policy entries so external sites cannot pollute your analytics workspace with spoofed events.
