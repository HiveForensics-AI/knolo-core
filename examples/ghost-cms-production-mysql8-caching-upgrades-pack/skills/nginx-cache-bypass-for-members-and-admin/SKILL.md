---
name: nginx-cache-bypass-for-members-and-admin
description: Cache public Ghost pages aggressively without leaking logged-in member sessions.
---
# Nginx Microcaching & Member Cookie Bypass Rules

## Operational Guidance
- Configure Nginx proxy_cache to bypass caching whenever ghost-members-ssr or ghost-admin-api-session cookies are present or when paths match /ghost/* or /members/*.
- Enable gzip/brotli and immutable Cache-Control on /assets/* and /content/images/* while keeping HTML cache TTL short (60s-300s) with stale-while-revalidate.
